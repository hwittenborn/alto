import { describe, expect, it, vi } from 'vitest';
import { Alto } from '../src/alto.ts';
import {
  GOOGLE_PROJECT_HEADER,
  googleProjectError,
  googleProjectSetupUrl,
  parseGoogleClientFile,
  usesSharedGoogleClient,
} from '../src/google-project.ts';
import type { Platform } from '../src/platform.ts';
import { getProvider } from '../src/providers.ts';
import { RcloneClient, RcloneError } from '../src/rclone/client.ts';
import { MemoryStorage } from '../src/storage.ts';

const ALTO_CLIENT = getProvider('gdrive').oauth!.clientId;

/** A client file as the Google Cloud console downloads it. */
const clientFile = (projectId: string, kind = 'installed') =>
  JSON.stringify({
    [kind]: {
      client_id: '829964260656-abc.apps.googleusercontent.com',
      project_id: projectId,
      auth_uri: 'https://accounts.google.com/o/oauth2/auth',
      client_secret: 'GOCSPX-secret',
      redirect_uris: ['http://localhost'],
    },
  });

// What rclone reports for Google's refusals.
const SERVICE_DISABLED =
  'googleapi: Error 403: Google Drive API has not been used in project 829964260656 before or it is disabled. ' +
  'Enable it by visiting https://console.developers.google.com/apis/api/drive.googleapis.com/overview?project=829964260656 then retry., accessNotConfigured';
const USER_PROJECT_DENIED =
  'googleapi: Error 403: Caller does not have required permission to use project someone-else-1. Grant the caller ' +
  'the roles/serviceusage.serviceUsageConsumer role, or a custom role with the serviceusage.services.use permission., forbidden';

const PROJECT_DELETED =
  "couldn't find root directory ID: googleapi: Error 400: Project 'projects/alto-123456' not found or deleted.\n" +
  'Details:\n[{"reason": "USER_PROJECT_DENIED"}]\n, badRequest';

interface Call {
  method: string;
  params: Record<string, unknown>;
}

/** An rclone rc server that answers from `handlers`, recording each call. */
function fakeRclone(handlers: Record<string, (params: Record<string, unknown>) => unknown>) {
  const calls: Call[] = [];
  const client = new RcloneClient({
    url: 'http://rclone.test/',
    fetch: (async (url: string, init: RequestInit) => {
      const method = url.replace('http://rclone.test/', '');
      const params = JSON.parse(String(init.body)) as Record<string, unknown>;
      calls.push({ method, params });
      try {
        const body = handlers[method]?.(params) ?? {};
        return new Response(JSON.stringify(body), { status: 200 });
      } catch (err) {
        return new Response(JSON.stringify({ error: (err as Error).message }), { status: 500 });
      }
    }) as typeof fetch,
  });
  return { client, calls };
}

const headersOf = (call: Call | undefined) =>
  (call?.params._config as { Headers?: { Key: string; Value: string }[] } | undefined)?.Headers ?? [];

const platform: Platform = {
  hostName: 'host',
  openAuthUrl: () => {},
  localFs: {
    homeDir: '/home/me',
    stat: async () => ({ isDir: true }),
    readTextFile: async () => null,
    writeTextFile: async () => {},
  },
};

describe('Google Cloud project files', () => {
  it('reads the project from the file the console downloads', () => {
    expect(parseGoogleClientFile(clientFile('superb-avatar-518407-k2'))).toBe('superb-avatar-518407-k2');
    expect(parseGoogleClientFile(clientFile('alto-123456', 'web'))).toBe('alto-123456');
  });

  it('turns down anything else', () => {
    expect(parseGoogleClientFile('not json')).toBeNull();
    expect(parseGoogleClientFile('{}')).toBeNull();
    expect(parseGoogleClientFile('null')).toBeNull();
    expect(parseGoogleClientFile(clientFile('Not A Project'))).toBeNull();
    expect(parseGoogleClientFile(clientFile('x'))).toBeNull();
  });

  it("explains Google's refusals", () => {
    expect(googleProjectError(SERVICE_DISABLED)).toMatch(/isn’t turned on/);
    expect(googleProjectError(USER_PROJECT_DENIED)).toMatch(/different Google account/);
    expect(googleProjectError(PROJECT_DELETED)).not.toBeNull();
    expect(googleProjectError('dial tcp: no such host')).toBeNull();
    expect(googleProjectError('object not found')).toBeNull();
  });

  it("a deleted project doesn't make files look deleted", () => {
    expect(new RcloneError('operations/stat', PROJECT_DELETED, 500).isNotFound).toBe(false);
    expect(new RcloneError('operations/stat', 'object not found', 500).isNotFound).toBe(true);
  });

  it("only needs a project for Alto's (or rclone's) own client", () => {
    expect(usesSharedGoogleClient({ type: 'drive', client_id: ALTO_CLIENT })).toBe(true);
    expect(usesSharedGoogleClient({ type: 'drive' })).toBe(true);
    expect(usesSharedGoogleClient({ type: 'drive', client_id: 'mine.apps.googleusercontent.com' })).toBe(false);
  });

  it("doesn't need one for a service account or the environment's credentials", () => {
    expect(usesSharedGoogleClient({ type: 'drive', service_account_file: '/home/me/key.json' })).toBe(false);
    expect(usesSharedGoogleClient({ type: 'drive', service_account_credentials: '{}' })).toBe(false);
    expect(usesSharedGoogleClient({ type: 'drive', env_auth: 'true' })).toBe(false);
    expect(usesSharedGoogleClient({ type: 'drive', env_auth: 'false', service_account_file: '' })).toBe(true);
  });
});

describe('RcloneClient remote headers', () => {
  it('sends a remote’s headers with every call that names it', async () => {
    const { client, calls } = fakeRclone({ 'operations/list': () => ({ list: [] }) });
    client.setRemoteHeaders('Drive', { [GOOGLE_PROJECT_HEADER]: 'alto-123456' });
    const header = [{ Key: GOOGLE_PROJECT_HEADER, Value: 'alto-123456' }];

    await client.list('Drive:', 'Documents');
    await client.copyFile('/home/me/Documents', 'a.txt', 'Drive:Documents', 'a.txt');
    await client.list('Other:', '');
    await client.list('/home/me', '');
    await client.list(':drive:', '');
    expect(calls.map(headersOf)).toEqual([header, header, [], [], []]);

    client.setRemoteHeaders('Drive', null);
    await client.list('Drive:', '');
    expect(headersOf(calls.at(-1))).toEqual([]);
  });
});

describe('Google Drive accounts', () => {
  async function setup(remote: Record<string, string>, about: () => unknown = () => ({ total: 100, used: 10 })) {
    const storage = new MemoryStorage();
    await storage.saveConfig({
      remotes: [{ name: 'Drive', provider: 'gdrive', addedAt: 1 }],
      folders: [{ id: 'docs', remote: 'Drive', localPath: '/home/me/Documents', remotePath: 'Documents', addedAt: 2 }],
    });
    const rclone = fakeRclone({
      'core/version': () => ({ version: 'v1.75.2' }),
      'config/dump': () => ({ Drive: remote }),
      'operations/about': about,
      'operations/stat': () => ({ item: { IsDir: true } }),
    });
    const alto = new Alto({
      rclone: rclone.client,
      storage,
      platform,
      autoSync: false,
      googleProjectWait: { timeout: 60, interval: 10 },
    });
    await alto.start();
    return { alto, storage, ...rclone };
  }

  it("don't sync until they have a project of the user's own", async () => {
    const { alto, calls } = await setup({ type: 'drive', client_id: ALTO_CLIENT });
    const state = alto.store.getState();
    expect(state.remotes[0]!.needsGoogleProject).toBe(true);
    expect(state.folders[0]!.runtime).toMatchObject({
      phase: 'error',
      message: expect.stringMatching(/one-time setup/),
    });
    expect(alto.engine.get('docs')).toBeUndefined();
    expect(calls.some((c) => c.method === 'operations/about')).toBe(false);

    const added = await alto.addFolder({ remote: 'Drive', localPath: '/home/me/Music', remotePath: 'Music' });
    expect(added).toMatchObject({ ok: false, error: { code: 'google-project' } });
    await alto.stop();
  });

  it('use the project once Google accepts it, from then on', async () => {
    const { alto, storage, calls } = await setup({ type: 'drive', client_id: ALTO_CLIENT });
    const result = await alto.setGoogleProject('Drive', clientFile('superb-avatar-518407-k2'));
    expect(result).toEqual({ ok: true, value: { project: 'superb-avatar-518407-k2' } });

    const header = [{ Key: GOOGLE_PROJECT_HEADER, Value: 'superb-avatar-518407-k2' }];
    expect(headersOf(calls.findLast((c) => c.method === 'operations/about'))).toEqual(header);
    expect((await storage.loadConfig()).remotes[0]!.googleProject).toBe('superb-avatar-518407-k2');
    expect(alto.store.getState().remotes[0]).toMatchObject({ needsGoogleProject: false, usage: { total: 100 } });
    expect(alto.engine.get('docs')).toBeDefined();

    await alto.listRemoteFolders('Drive', '');
    expect(headersOf(calls.at(-1))).toEqual(header);
    await alto.stop();

    // After a restart too.
    const again = fakeRclone({
      'core/version': () => ({ version: 'v1.75.2' }),
      'config/dump': () => ({ Drive: { type: 'drive', client_id: ALTO_CLIENT } }),
      'operations/about': () => ({}),
    });
    const restarted = new Alto({ rclone: again.client, storage, platform, autoSync: false });
    await restarted.start();
    expect(restarted.store.getState().remotes[0]!.needsGoogleProject).toBe(false);
    await restarted.listRemoteFolders('Drive', '');
    expect(headersOf(again.calls.at(-1))).toEqual(header);
    await restarted.stop();
  });

  it('ask again while Google gets a new project ready', async () => {
    let asked = 0;
    const { alto, storage } = await setup({ type: 'drive', client_id: ALTO_CLIENT }, () => {
      if (++asked < 3) throw new Error(USER_PROJECT_DENIED);
      return { total: 100 };
    });
    expect(await alto.setGoogleProject('Drive', clientFile('academic-torch-518605-v8'))).toMatchObject({ ok: true });
    expect(asked).toBe(3);
    expect((await storage.loadConfig()).remotes[0]!.googleProject).toBe('academic-torch-518605-v8');
    await alto.stop();
  });

  it("don't ask again after an error that isn't about the project", async () => {
    let asked = 0;
    const { alto } = await setup({ type: 'drive', client_id: ALTO_CLIENT }, () => {
      asked++;
      throw new Error('dial tcp: no such host');
    });
    expect(await alto.setGoogleProject('Drive', clientFile('academic-torch-518605-v8'))).toMatchObject({ ok: false });
    expect(asked).toBe(1);
    await alto.stop();
  });

  it('keep waiting when Google turns the project down', async () => {
    const { alto, calls } = await setup({ type: 'drive', client_id: ALTO_CLIENT }, () => {
      throw new Error(SERVICE_DISABLED);
    });
    const result = await alto.setGoogleProject('Drive', clientFile('beaming-ion-518407-f1'));
    expect(result).toMatchObject({ ok: false, error: { body: expect.stringMatching(/isn’t turned on/) } });
    expect(alto.store.getState().remotes[0]!.needsGoogleProject).toBe(true);
    expect(alto.engine.get('docs')).toBeUndefined();

    // The project that was turned down isn't sent any more.
    await alto.listRemoteFolders('Drive', '');
    expect(headersOf(calls.at(-1))).toEqual([]);

    const notAFile = await alto.setGoogleProject('Drive', '{"web":{}}');
    expect(notAFile).toMatchObject({ ok: false, error: { code: 'invalid' } });
    await alto.stop();
  });

  it('stick with the first file while it is being checked', async () => {
    let refuse = true;
    const { alto, storage, calls } = await setup({ type: 'drive', client_id: ALTO_CLIENT }, () => {
      if (refuse) throw new Error(USER_PROJECT_DENIED);
      return { total: 100 };
    });
    const first = alto.setGoogleProject('Drive', clientFile('alto-123456'));
    const second = alto.setGoogleProject('Drive', clientFile('superb-avatar-518407-k2'));
    setTimeout(() => (refuse = false), 25);
    expect(await first).toMatchObject({ ok: true });
    expect(await second).toEqual(await first);
    expect(await storage.loadConfig()).toMatchObject({ remotes: [{ googleProject: 'alto-123456' }] });
    const asked = calls.filter((c) => c.method === 'operations/about').map((c) => headersOf(c)[0]?.Value);
    expect(new Set(asked)).toEqual(new Set(['alto-123456']));
    await alto.stop();
  });

  it("don't use a project that couldn't be saved", async () => {
    const { alto, storage, calls } = await setup({ type: 'drive', client_id: ALTO_CLIENT });
    const save = storage.saveConfig.bind(storage);
    storage.saveConfig = async () => {
      throw new Error('database or disk is full');
    };
    const result = await alto.setGoogleProject('Drive', clientFile('superb-avatar-518407-k2'));
    expect(result).toMatchObject({ ok: false, error: { code: 'storage', detail: 'database or disk is full' } });
    expect(alto.store.getState().remotes[0]!.needsGoogleProject).toBe(true);
    await alto.listRemoteFolders('Drive', '');
    expect(headersOf(calls.at(-1))).toEqual([]);

    storage.saveConfig = save;
    expect(await alto.setGoogleProject('Drive', clientFile('superb-avatar-518407-k2'))).toMatchObject({ ok: true });
    await alto.stop();
  });

  it('with a custom client of their own need no setup', async () => {
    const { alto } = await setup({ type: 'drive', client_id: 'mine.apps.googleusercontent.com' });
    expect(alto.store.getState().remotes[0]!.needsGoogleProject).toBe(false);
    expect(alto.engine.get('docs')).toBeDefined();
    await alto.stop();
  });

  describe('whose project stops working', () => {
    async function running(folders = true) {
      const storage = new MemoryStorage();
      await storage.saveConfig({
        remotes: [{ name: 'Drive', provider: 'gdrive', addedAt: 1, googleProject: 'alto-123456' }],
        folders: folders
          ? [{ id: 'docs', remote: 'Drive', localPath: '/home/me/Documents', remotePath: 'Documents', addedAt: 2 }]
          : [],
      });
      // Google's error for requests that count against the first project, while it has one.
      const google: { error: string | null } = { error: null };
      const answer = (body: unknown) => (params: Record<string, unknown>) => {
        const project = headersOf({ method: '', params })[0]?.Value;
        if (google.error && project === 'alto-123456') throw new Error(google.error);
        return body;
      };
      const rclone = fakeRclone({
        'core/version': () => ({ version: 'v1.75.2' }),
        'config/dump': () => ({ Drive: { type: 'drive', client_id: ALTO_CLIENT } }),
        'operations/about': answer({ total: 100 }),
        'operations/fsinfo': answer({ Precision: 1, Hashes: [], Features: {} }),
        'operations/list': answer({ list: [] }),
        'operations/stat': answer({ item: { IsDir: true } }),
      });
      const alto = new Alto({
        rclone: rclone.client,
        storage,
        platform,
        autoSync: false,
        googleProjectWait: { timeout: 60, interval: 10 },
      });
      const needsSetup = () => alto.store.getState().remotes[0]!.needsGoogleProject;
      return { alto, storage, google, needsSetup, calls: rclone.calls };
    }

    it('need the setup again, and sync once they have a new one', async () => {
      const { alto, storage, google, needsSetup } = await running();
      await alto.start();
      await alto.engine.get('docs')!.sync();
      expect(alto.engine.get('docs')!.runtime.phase).toBe('idle');
      expect(needsSetup()).toBe(false);

      google.error = PROJECT_DELETED;
      await alto.engine.get('docs')!.sync();
      await vi.waitFor(() => expect(needsSetup()).toBe(true));
      const [folder] = alto.store.getState().folders;
      expect(folder!.runtime).toMatchObject({ phase: 'error', message: expect.stringMatching(/one-time setup/) });

      expect(await alto.setGoogleProject('Drive', clientFile('superb-avatar-518407-k2'))).toMatchObject({ ok: true });
      expect(needsSetup()).toBe(false);
      await alto.engine.get('docs')!.sync();
      expect(alto.engine.get('docs')!.runtime.phase).toBe('idle');
      expect(await storage.loadConfig()).toMatchObject({
        remotes: [{ googleProject: 'superb-avatar-518407-k2' }],
        folders: [{ id: 'docs' }],
      });
      await alto.stop();
    });

    it('ask Google directly before needing the setup, and only once', async () => {
      const { alto, google, needsSetup, calls } = await running();
      await alto.start();
      const asked = () => calls.filter((c) => c.method === 'operations/about').length;
      await vi.waitFor(() => expect(asked()).toBe(1));

      // Refused while syncing, but not when asked.
      google.error = SERVICE_DISABLED;
      await alto.engine.get('docs')!.sync();
      google.error = null;
      await vi.waitFor(() => expect(asked()).toBe(2));
      expect(needsSetup()).toBe(false);

      google.error = SERVICE_DISABLED;
      await alto.engine.get('docs')!.sync();
      await vi.waitFor(() => expect(needsSetup()).toBe(true));
      expect(asked()).toBe(3);
      await alto.stop();
    });

    it("don't once the project works again", async () => {
      const { alto, google, needsSetup } = await running();
      await alto.start();
      google.error = SERVICE_DISABLED;
      await alto.engine.get('docs')!.sync();
      await vi.waitFor(() => expect(needsSetup()).toBe(true));
      google.error = null;
      await alto.engine.get('docs')!.sync();
      await vi.waitFor(() => expect(needsSetup()).toBe(false));
      await alto.stop();
    });

    it('need the setup again without any folders too', async () => {
      const { alto, google, needsSetup } = await running(false);
      google.error = PROJECT_DELETED;
      await alto.start();
      await vi.waitFor(() => expect(needsSetup()).toBe(true));
      await alto.stop();
    });
  });

  describe('the account to make the project with', () => {
    async function start(cfg: (renewed: boolean) => Record<string, string>, reply: () => Response, project?: string) {
      const storage = new MemoryStorage();
      await storage.saveConfig({
        remotes: [{ name: 'Drive', provider: 'gdrive', addedAt: 1, ...(project ? { googleProject: project } : {}) }],
        folders: [],
      });
      let renewed = false;
      const rclone = fakeRclone({
        'core/version': () => ({ version: 'v1.75.2' }),
        'config/dump': () => ({ Drive: { type: 'drive', client_id: ALTO_CLIENT, ...cfg(renewed) } }),
        'operations/about': () => {
          renewed = true;
          return { total: 100 };
        },
      });
      const asked: { url: string; token: string | null }[] = [];
      const alto = new Alto({
        rclone: rclone.client,
        storage,
        platform,
        autoSync: false,
        fetch: (async (url: string, init: RequestInit) => {
          asked.push({ url, token: new Headers(init.headers).get('Authorization') });
          return reply();
        }) as typeof fetch,
      });
      await alto.start();
      await new Promise((resolve) => setTimeout(resolve, 50));
      const email = alto.store.getState().remotes[0]!.googleEmail;
      await alto.stop();
      return { email, asked };
    }
    const token = (access: string, expiry: string) => ({ token: JSON.stringify({ access_token: access, expiry }) });
    const alice = () => Response.json({ user: { emailAddress: 'alice@example.com' } });

    it('is looked up with the sign-in Alto has', async () => {
      const { email, asked } = await start(() => token('good', '2999-01-01T00:00:00Z'), alice);
      expect(email).toBe('alice@example.com');
      expect(asked).toEqual([{ url: expect.stringContaining('/drive/v3/about?'), token: 'Bearer good' }]);
    });

    it('has rclone renew a sign-in that ran out first', async () => {
      const { email, asked } = await start(
        (renewed) => (renewed ? token('new', '2999-01-01T00:00:00Z') : token('old', '2020-01-01T00:00:00Z')),
        alice,
      );
      expect(email).toBe('alice@example.com');
      expect(asked.map((a) => a.token)).toEqual(['Bearer new']);
    });

    it("is left out when Google won't say, and not looked up when it isn't needed", async () => {
      const refused = await start(
        () => token('good', '2999-01-01T00:00:00Z'),
        () => new Response('{}', { status: 401 }),
      );
      expect(refused.email).toBeUndefined();
      expect((await start(() => ({}), alice)).asked).toEqual([]);
      expect((await start(() => token('good', '2999-01-01T00:00:00Z'), alice, 'alto-123456')).asked).toEqual([]);
    });

    it('is named in the setup link', () => {
      const setup = googleProjectSetupUrl(null);
      expect(setup).toMatch(/^https:\/\/console\.cloud\.google\.com\//);
      const url = new URL(googleProjectSetupUrl('alice+drive@example.com'));
      expect(url.origin + url.pathname).toBe('https://accounts.google.com/AccountChooser');
      expect(url.searchParams.get('Email')).toBe('alice+drive@example.com');
      expect(url.searchParams.get('continue')).toBe(setup);
    });
  });
});
