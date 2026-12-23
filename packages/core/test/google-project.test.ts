import { afterEach, describe, expect, it, vi } from 'vitest';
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

  it.each([
    [{ client_id: ALTO_CLIENT }, true],
    [{}, true],
    [{ client_id: 'mine.apps.googleusercontent.com' }, false],
    [{ service_account_file: '/home/me/key.json' }, false],
    [{ service_account_credentials: '{}' }, false],
    [{ env_auth: 'true' }, false],
    [{ env_auth: 'false', service_account_file: '' }, true],
  ])('%j counts against a shared project: %s', (cfg: Record<string, string>, shared) => {
    expect(usesSharedGoogleClient(cfg)).toBe(shared);
  });

  it('names the account in the setup link', () => {
    const plain = googleProjectSetupUrl();
    expect(plain).toMatch(/^https:\/\/console\.cloud\.google\.com\//);
    const url = new URL(googleProjectSetupUrl('alice+drive@example.com'));
    expect(url.origin + url.pathname).toBe('https://accounts.google.com/AccountChooser');
    expect(Object.fromEntries(url.searchParams)).toEqual({ Email: 'alice+drive@example.com', continue: plain });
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

    client.setRemoteHeaders('Drive', {});
    await client.list('Drive:', '');
    expect(headersOf(calls.at(-1))).toEqual([]);
  });
});

describe('Google Drive accounts', () => {
  let alto: Alto;
  afterEach(async () => {
    vi.unstubAllGlobals();
    await alto.stop();
  });

  async function setup({
    remote = {},
    project,
    folders = true,
    about = () => ({ total: 100 }),
    requireGoogleProject,
  }: {
    remote?: Record<string, string> | (() => Record<string, string>);
    project?: string;
    folders?: boolean;
    about?: () => unknown;
    requireGoogleProject?: boolean;
  } = {}) {
    const storage = new MemoryStorage();
    await storage.saveConfig({
      remotes: [{ name: 'Drive', provider: 'gdrive', addedAt: 1, googleProject: project }],
      folders: folders
        ? [{ id: 'docs', remote: 'Drive', localPath: '/home/me/Documents', remotePath: 'Documents', addedAt: 2 }]
        : [],
    });
    // Google's error for requests that count against the first project, while it has one.
    const google: { error: string | null } = { error: null };
    const answer = (body: () => unknown) => (params: Record<string, unknown>) => {
      if (google.error && projectOf({ method: '', params }) === 'alto-123456') throw new Error(google.error);
      return body();
    };
    const { client, calls } = fakeRclone({
      'core/version': () => ({ version: 'v1.75.2' }),
      'config/dump': () => ({
        Drive: { type: 'drive', client_id: ALTO_CLIENT, ...(typeof remote === 'function' ? remote() : remote) },
      }),
      'operations/about': answer(about),
      'operations/fsinfo': answer(() => ({ Precision: 1, Hashes: [], Features: {} })),
      'operations/list': answer(() => ({ list: [] })),
      'operations/stat': answer(() => ({ item: { IsDir: true } })),
    });
    alto = new Alto({
      rclone: client,
      storage,
      platform,
      requireGoogleProject,
      googleProjectWait: { timeout: 60, interval: 10 },
    });
    await alto.setHeld('Synced by hand');
    return {
      storage,
      google,
      abouts: () => calls.filter((c) => c.method === 'operations/about'),
      drive: () => alto.store.getState().remotes[0]!,
      sync: () => alto.engine.get('docs')!.sync(),
      savedProject: async () => (await storage.loadConfig()).remotes[0]!.googleProject,
      /** The project that requests count against now. */
      usedProject: async () => {
        await alto.listFolders('Drive', '');
        return projectOf(calls.at(-1));
      },
    };
  }
  const projectOf = (call: Call | undefined) => headersOf(call)[0]?.Value;
  const accepted = { ok: true, value: { project: 'alto-123456' } };

  it("don't sync until they have a project of the user's own", async () => {
    const { drive, abouts } = await setup();
    await alto.start();
    expect(drive().needsGoogleProject).toBe(true);
    expect(alto.store.getState().folders[0]!.runtime).toMatchObject({
      phase: 'error',
      message: expect.stringMatching(/one-time setup/),
    });
    expect(alto.engine.get('docs')).toBeUndefined();
    expect(abouts()).toEqual([]);

    const added = await alto.addFolder({ remote: 'Drive', localPath: '/home/me/Music', remotePath: 'Music' });
    expect(added).toMatchObject({ ok: false, error: { code: 'google-project' } });
  });

  it('sync without one in apps that have no setup for it', async () => {
    const { drive, abouts } = await setup({ requireGoogleProject: false });
    await alto.start();
    expect(drive().needsGoogleProject).toBe(false);
    expect(alto.engine.get('docs')).toBeDefined();
    expect(abouts().map(projectOf)).toEqual([undefined]);
  });

  it('use the project once Google accepts it', async () => {
    const { drive, abouts, savedProject, usedProject } = await setup();
    await alto.start();
    expect(await alto.setGoogleProject('Drive', clientFile('alto-123456'))).toEqual(accepted);
    expect(abouts().map(projectOf)).toEqual(['alto-123456']);
    expect(await savedProject()).toBe('alto-123456');
    expect(drive()).toMatchObject({ needsGoogleProject: false, usage: { total: 100 } });
    expect(alto.engine.get('docs')).toBeDefined();
    expect(await usedProject()).toBe('alto-123456');
  });

  it('ask again while Google gets a new project ready, sticking with the first file', async () => {
    let refusals = 2;
    const { abouts, savedProject } = await setup({
      about: () => {
        if (refusals-- > 0) throw new Error(USER_PROJECT_DENIED);
        return { total: 100 };
      },
    });
    await alto.start();
    const first = alto.setGoogleProject('Drive', clientFile('alto-123456'));
    const second = alto.setGoogleProject('Drive', clientFile('superb-avatar-518407-k2'));
    expect(await Promise.all([first, second])).toEqual([accepted, accepted]);
    expect(abouts().map(projectOf)).toEqual(['alto-123456', 'alto-123456', 'alto-123456']);
    expect(await savedProject()).toBe('alto-123456');
  });

  it("don't ask again after an error that isn't about the project", async () => {
    const { abouts } = await setup({
      about: () => {
        throw new Error('dial tcp: no such host');
      },
    });
    await alto.start();
    expect(await alto.setGoogleProject('Drive', clientFile('alto-123456'))).toMatchObject({ ok: false });
    expect(abouts()).toHaveLength(1);
  });

  it('keep waiting when Google turns the project down', async () => {
    const { google, drive, usedProject } = await setup();
    await alto.start();
    google.error = SERVICE_DISABLED;
    const result = await alto.setGoogleProject('Drive', clientFile('alto-123456'));
    expect(result).toMatchObject({ ok: false, error: { body: expect.stringMatching(/isn’t turned on/) } });
    expect(drive().needsGoogleProject).toBe(true);
    expect(alto.engine.get('docs')).toBeUndefined();
    expect(await usedProject()).toBeUndefined();

    const notAFile = await alto.setGoogleProject('Drive', '{"web":{}}');
    expect(notAFile).toMatchObject({ ok: false, error: { code: 'invalid' } });
  });

  it("don't use a project that couldn't be saved", async () => {
    const { storage, drive, usedProject } = await setup();
    await alto.start();
    vi.spyOn(storage, 'saveConfig').mockRejectedValueOnce(new Error('database or disk is full'));
    const result = await alto.setGoogleProject('Drive', clientFile('alto-123456'));
    expect(result).toMatchObject({ ok: false, error: { code: 'storage', detail: 'database or disk is full' } });
    expect(drive().needsGoogleProject).toBe(true);
    expect(await usedProject()).toBeUndefined();
    expect(await alto.setGoogleProject('Drive', clientFile('alto-123456'))).toEqual(accepted);
  });

  it('with a custom client of their own need no setup', async () => {
    const { drive } = await setup({ remote: { client_id: 'mine.apps.googleusercontent.com' } });
    await alto.start();
    expect(drive().needsGoogleProject).toBe(false);
    expect(alto.engine.get('docs')).toBeDefined();
  });

  it('need the setup again when their project stops working, and sync once they have a new one', async () => {
    const { google, drive, sync, savedProject } = await setup({ project: 'alto-123456' });
    await alto.start();
    await sync();
    expect(alto.engine.get('docs')!.runtime.phase).toBe('idle');
    expect(drive().needsGoogleProject).toBe(false);

    google.error = PROJECT_DELETED;
    await sync();
    await vi.waitFor(() => expect(drive().needsGoogleProject).toBe(true));
    const { runtime } = alto.store.getState().folders[0]!;
    expect(runtime).toMatchObject({ phase: 'error', message: expect.stringMatching(/one-time setup/) });

    const result = await alto.setGoogleProject('Drive', clientFile('superb-avatar-518407-k2'));
    expect(result).toMatchObject({ ok: true });
    expect(drive().needsGoogleProject).toBe(false);
    await sync();
    expect(alto.engine.get('docs')!.runtime.phase).toBe('idle');
    expect(await savedProject()).toBe('superb-avatar-518407-k2');
  });

  it('ask Google directly before needing the setup again, and only until the project works', async () => {
    const { google, drive, sync, abouts } = await setup({ project: 'alto-123456' });
    await alto.start();
    await vi.waitFor(() => expect(abouts()).toHaveLength(1));

    // Refused while syncing, but not when asked.
    google.error = SERVICE_DISABLED;
    await sync();
    google.error = null;
    await vi.waitFor(() => expect(abouts()).toHaveLength(2));
    // Other changes to the state don't ask about the same error again.
    await alto.refreshRemoteUsage('Drive');
    await new Promise((resolve) => setTimeout(resolve, 150));
    expect(abouts()).toHaveLength(3);
    expect(drive().needsGoogleProject).toBe(false);

    google.error = SERVICE_DISABLED;
    await sync();
    await vi.waitFor(() => expect(drive().needsGoogleProject).toBe(true));
    google.error = null;
    await sync();
    await vi.waitFor(() => expect(drive().needsGoogleProject).toBe(false));
  });

  it('need the setup again without any folders too', async () => {
    const { google, drive } = await setup({ project: 'alto-123456', folders: false });
    google.error = PROJECT_DELETED;
    await alto.start();
    await vi.waitFor(() => expect(drive().needsGoogleProject).toBe(true));
  });

  describe('look up their email with the sign-in Alto has', () => {
    const token = (access: string, year = 2999) => ({
      token: JSON.stringify({ access_token: access, expiry: `${year}-01-01T00:00:00Z` }),
    });
    /** Starts Alto, with a Google that answers `reply`. */
    async function lookUp(options: Parameters<typeof setup>[0], reply = { user: { emailAddress: 'a@example.com' } }) {
      const google = vi.fn(async (_url: string, _init: RequestInit) => Response.json(reply));
      vi.stubGlobal('fetch', google);
      const { drive } = await setup({ folders: false, ...options });
      await alto.start();
      await new Promise((resolve) => setTimeout(resolve, 50));
      return { email: drive().googleEmail, tokens: google.mock.calls.map(([, init]) => init.headers) };
    }

    it('having rclone renew it first if it ran out', async () => {
      const good = { email: 'a@example.com', tokens: [{ Authorization: 'Bearer good' }] };
      expect(await lookUp({ remote: token('good') })).toEqual(good);
      let renewed = false;
      const remote = () => (renewed ? token('good') : token('old', 2020));
      expect(await lookUp({ remote, about: () => (renewed = true) && {} })).toEqual(good);
    });

    it("but not without one, or when it isn't needed", async () => {
      expect((await lookUp({})).tokens).toEqual([]);
      expect((await lookUp({ remote: token('good'), project: 'alto-123456' })).tokens).toEqual([]);
    });
  });
});
