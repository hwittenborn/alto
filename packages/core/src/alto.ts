import { nanoid } from 'nanoid/non-secure';
import { shallow } from 'zustand/shallow';
import { createStore, type StoreApi } from 'zustand/vanilla';
import { overallStatus } from './describe.ts';
import { EXCLUSION_FILE_NAME, parseExclusionFile, serializeExclusionFile } from './exclusions.ts';
import {
  GOOGLE_PROJECT_HEADER,
  googleProjectError,
  parseGoogleClientFile,
  usesSharedGoogleClient,
} from './google-project.ts';

import { baseName, formatLocalPath, isWithin, joinPath, normalizeLocalPath, normalizeRemotePath } from './paths.ts';
import type { Platform } from './platform.ts';
import {
  answerConfigQuestion,
  buildRemoteConfig,
  describeAccount,
  detectProvider,
  getProvider,
  type RcloneRemoteConfig,
  signsInWithBrowser,
} from './providers.ts';
import { delay, errorText, type RcloneClient, rcloneErrorKind, type RcloneErrorKind } from './rclone/client.ts';
import type { RcloneAbout, RcloneConfigOut } from './rclone/types.ts';
import {
  type ActionError,
  type ActionResult,
  type AddFolderInput,
  type AltoApi,
  type AltoState,
  type CreateRemoteInput,
  type FolderView,
  initialState,
  type LoginView,
  type RemoteView,
} from './state.ts';
import { type AltoConfig, type AltoStorage, emptyConfig, type FolderRecord, type RemoteRecord } from './storage.ts';
import { SyncEngine, type SyncEngineOptions } from './sync/engine.ts';
import type { ConflictChoice, ConflictResolution } from './sync/folder.ts';
import type { ItemState, Side } from './sync/types.ts';
import { validateLoginForm } from './validation.ts';

export interface AltoOptions extends Omit<SyncEngineOptions, 'onChange'> {
  /** How long to wait for Google to make a new project usable, and how often to ask, in ms. */
  googleProjectWait?: { timeout: number; interval: number };
}

/** Everything a UI needs: commands plus an observable state store. */
export interface AltoClient extends AltoApi {
  readonly store: StoreApi<AltoState>;
}

const fail = (
  code: string,
  message: string,
  extra: { body?: string; detail?: string } = {},
): { ok: false; error: ActionError } => ({ ok: false, error: { code, message, ...extra } });

const LOGIN_ERRORS: Record<RcloneErrorKind, string> = {
  tls: 'Unable to set up a secure connection to the server. Check that its certificate is valid and try again.',
  connect: 'Unable to connect to the server. Check your internet connection and try again.',
  // The server answered, but there's nothing at the URL (e.g. a Nextcloud
  // URL pointing at the wrong server or path).
  'not-found': "The server was reached, but its files weren't found there. Check the server URL and try again.",
  '2fa': 'A 2FA code is required to log in to this account. Provide one and try again.',
  auth: 'Unable to authenticate to the server. Check your login credentials and try again.',
};

const GOOGLE_PROJECT_MESSAGE = 'Google Drive needs a one-time setup before this folder can sync.';

/** The views, with the previous object for each that didn't change: screens only draw those that did. */
function keepUnchanged<T extends object>(previous: T[], next: T[]): T[] {
  return next.map((view) => previous.find((p) => shallow(p, view)) ?? view);
}

/**
 * The Alto application core: owns the configuration, remotes, logins and the
 * sync engine, and exposes them as commands plus an observable state store.
 *
 * It runs anywhere JavaScript and an rclone rc endpoint are available: the
 * Electron main process today, a React Native JS thread tomorrow.
 */
export class Alto {
  readonly store: StoreApi<AltoState>;
  readonly engine: SyncEngine;
  private readonly rclone: RcloneClient;
  private readonly storage: AltoStorage;
  private readonly platform: Platform;
  private config: AltoConfig = emptyConfig();
  private remoteConfigs = new Map<string, Record<string, string>>();
  private usage = new Map<string, RemoteView['usage']>();
  private readonly logins = new Map<string, LoginView & { abort: AbortController }>();
  /** Stops the folder that's being added, if any. */
  private addingFolder: AbortController | null = null;
  private notifyScheduled = false;
  private started = false;
  private readonly googleProjectWait: { timeout: number; interval: number };
  /** Remotes whose project Google doesn't accept any more, and since when. */
  private readonly refusedProjects = new Map<string, number>();
  /** Folder errors already looked into. */
  private readonly checkedErrors = new WeakSet<object>();
  private readonly googleEmails = new Map<string, string>();
  /** Setups in progress (`setGoogleProject`). */
  private readonly projectSetups = new Map<RemoteRecord, Promise<ActionResult<{ project: string }>>>();

  constructor(options: AltoOptions) {
    this.rclone = options.rclone;
    this.storage = options.storage;
    this.platform = options.platform;
    this.googleProjectWait = options.googleProjectWait ?? { timeout: 120_000, interval: 5_000 };
    this.store = createStore<AltoState>(() =>
      initialState(options.platform.localFs.homeDir, options.platform.hostName),
    );
    this.engine = new SyncEngine({ ...options, onChange: () => this.scheduleNotify() });
  }

  private log(level: 'debug' | 'info' | 'warn' | 'error', message: string, ...data: unknown[]) {
    this.platform.log?.(level, message, ...data);
  }

  // --- lifecycle -------------------------------------------------------------

  /** Load configuration, connect to rclone and start syncing. */
  async start(): Promise<void> {
    if (this.started) return;
    this.started = true;
    try {
      const version = await this.rclone.version();
      this.config = await this.storage.loadConfig();
      await this.refreshRemotes();
      for (const r of this.config.remotes) this.applyGoogleProject(r.name, r.googleProject);
      for (const folder of this.config.folders) {
        if (!this.needsGoogleProject(folder.remote)) this.engine.add({ ...folder });
      }
      if (this.store.getState().held === null) this.engine.start();
      // All at once: ready without the accounts would look like there are none.
      this.notify({ ready: true, rcloneVersion: version.version, error: null });
      for (const remote of this.config.remotes) {
        void this.refreshRemoteUsage(remote.name);
        void this.findGoogleEmail(remote.name);
      }
    } catch (err) {
      this.log('error', 'Failed to start', err);
      this.setState({
        ready: false,
        error: errorText(err),
      });
      throw err;
    }
  }

  /**
   * Hold off syncing, with the reason to show ("Waiting for Wi-Fi"), or carry
   * on with null. Everything else keeps working. Can be called before `start()`.
   */
  async setHeld(held: string | null): Promise<void> {
    const before = this.store.getState();
    if (before.held === held) return;
    this.setState({ held });
    // Only another reason: it was held off already.
    if (!before.ready || (before.held !== null && held !== null)) return;
    if (held === null) this.engine.start();
    else await this.engine.stop();
    this.notify();
  }

  async stop(): Promise<void> {
    await this.engine.stop();
    for (const login of this.logins.values()) login.abort.abort();
  }

  private async saveConfig(): Promise<void> {
    await this.storage.saveConfig(this.config);
  }

  // --- state -----------------------------------------------------------------

  private scheduleNotify(): void {
    if (this.notifyScheduled) return;
    this.notifyScheduled = true;
    setTimeout(() => {
      if (this.notifyScheduled) this.notify();
    }, 50);
  }

  private setState(partial: Partial<Omit<AltoState, 'revision'>>): void {
    this.store.setState({ ...partial, revision: this.store.getState().revision + 1 });
  }

  private notify(extra: Partial<Omit<AltoState, 'revision'>> = {}): void {
    this.notifyScheduled = false;
    // Google can stop accepting a project (it was deleted, say), or accept it again.
    for (const { id, remote } of this.config.folders) {
      const runtime = this.engine.get(id)?.runtime;
      if (runtime?.phase === 'error' && googleProjectError(runtime.message ?? '') && !this.checkedErrors.has(runtime)) {
        this.checkedErrors.add(runtime);
        void this.refreshRemoteUsage(remote);
      } else if (runtime?.phase === 'idle' && runtime.lastCheckedAt! > (this.refusedProjects.get(remote) ?? Infinity)) {
        this.refusedProjects.delete(remote);
      }
    }
    const remotes: RemoteView[] = this.config.remotes.map((r) => {
      const cfg = this.remoteConfigs.get(r.name) ?? {};
      return {
        name: r.name,
        provider: r.provider,
        account: describeAccount(cfg),
        usage: this.usage.get(r.name) ?? null,
        needsGoogleProject: this.needsGoogleProject(r.name),
        googleEmail: this.googleEmails.get(r.name),
      };
    });
    const folders: FolderView[] = this.config.folders.map((f) => {
      const folder = this.engine.get(f.id);
      return {
        ...f,
        runtime: folder?.runtime ?? {
          phase: 'error',
          message: `The remote '${f.remote}' is missing from rclone's configuration.`,
          lastCheckedAt: null,
          progress: null,
          issues: [],
        },
      };
    });
    for (const f of folders) {
      if (f.runtime.phase === 'error' && this.needsGoogleProject(f.remote))
        f.runtime = { ...f.runtime, message: GOOGLE_PROJECT_MESSAGE };
    }
    const logins = [...this.logins.values()].map(({ abort: _abort, ...view }) => view);
    const previous = this.store.getState();
    this.setState({
      ...extra,
      remotes: keepUnchanged(previous.remotes, remotes),
      folders: keepUnchanged(previous.folders, folders),
      logins,
      overall: overallStatus(folders, remotes),
    });
  }

  // --- remotes ---------------------------------------------------------------

  /** Re-read remotes from rclone and reconcile them with Alto's config. */
  private async refreshRemotes(): Promise<void> {
    const dump = await this.rclone.dumpConfig();
    this.remoteConfigs = new Map(Object.entries(dump));
    const known = new Set(this.config.remotes.map((r) => r.name));
    let changed = false;
    // Remotes added to rclone.conf by hand show up too.
    for (const [name, cfg] of this.remoteConfigs) {
      if (!known.has(name)) {
        this.config.remotes.push({ name, provider: detectProvider(cfg), addedAt: Date.now() });
        changed = true;
      }
    }
    // Remotes removed from rclone.conf take their folder pairs with them.
    const gone = this.config.folders.filter((f) => !this.remoteConfigs.has(f.remote));
    for (const f of gone) await this.engine.remove(f.id);
    this.config.folders = this.config.folders.filter((f) => this.remoteConfigs.has(f.remote));
    const before = this.config.remotes.length;
    this.config.remotes = this.config.remotes.filter((r) => this.remoteConfigs.has(r.name));
    if (this.config.remotes.length !== before || gone.length > 0) changed = true;
    for (const r of this.config.remotes) {
      const detected = detectProvider(this.remoteConfigs.get(r.name) ?? {});
      if (detected && detected !== r.provider) {
        r.provider = detected;
        changed = true;
      }
    }
    if (changed) await this.saveConfig();
  }

  /** Whether a remote is a Google Drive account without a (working) project of the user's own. */
  private needsGoogleProject(name: string): boolean {
    const record = this.config.remotes.find((r) => r.name === name);
    return (
      record?.provider === 'gdrive' &&
      (!record.googleProject || this.refusedProjects.has(name)) &&
      usesSharedGoogleClient(this.remoteConfigs.get(name) ?? {})
    );
  }

  /** Tell rclone which project a remote's requests count against. */
  private applyGoogleProject(remote: string, project?: string): void {
    this.rclone.setRemoteHeaders(remote, project ? { [GOOGLE_PROJECT_HEADER]: project } : {});
  }

  /** Look up which Google account a remote's project has to be made with. The setup does without if this fails. */
  private async findGoogleEmail(name: string): Promise<void> {
    const readToken = async () => JSON.parse((await this.rclone.dumpConfig())[name]?.token || 'null');
    while (this.needsGoogleProject(name) && !this.googleEmails.has(name)) {
      try {
        let token = await readToken();
        if (token && !(Date.parse(token.expiry) > Date.now() + 60_000)) {
          // Any request has rclone get a new one, even if it's turned down.
          await this.rclone.about(`${name}:`).catch(() => {});
          token = await readToken();
        }
        if (!token) return;
        const res = await fetch('https://www.googleapis.com/drive/v3/about?fields=user(emailAddress)', {
          headers: { Authorization: `Bearer ${token.access_token}` },
          signal: AbortSignal.timeout(30_000),
        });
        // Unless the account was removed meanwhile.
        if (res.ok && this.needsGoogleProject(name)) this.googleEmails.set(name, (await res.json()).user.emailAddress);
        return this.notify();
      } catch (err) {
        // Likely offline, such as when Alto starts along with the computer.
        this.log('debug', "Couldn't look up the Google account", err);
        await delay(60_000);
      }
    }
  }

  /** Try a remote's new project. Google can turn one down for a few minutes after it's made. */
  private async askGoogle(record: RemoteRecord): Promise<RcloneAbout> {
    const { timeout, interval } = this.googleProjectWait;
    const deadline = Date.now() + timeout;
    for (;;) {
      try {
        return await this.rclone.about(`${record.name}:`);
      } catch (err) {
        const retry = googleProjectError(String(err)) && Date.now() + interval <= deadline;
        if (!retry || !this.config.remotes.includes(record)) throw err;
        await delay(interval);
      }
    }
  }

  /** Log in, in the browser where the provider asks for that. Progress is reported in `state.logins`. */
  async createRemote(input: CreateRemoteInput): Promise<ActionResult<{ name: string }>> {
    const provider = getProvider(input.provider);
    const name = input.name.trim();
    const { valid, errors } = validateLoginForm(input.provider, name, input.values, [...this.remoteConfigs.keys()]);
    if (!valid) return fail('invalid', 'Unable to log in', { body: Object.values(errors)[0] ?? '' });
    if ([...this.logins.values()].some((l) => l.status !== 'cancelled' || l.name === name)) {
      return fail('busy', 'Another login is already in progress.');
    }

    const browser = signsInWithBrowser(input.provider, input.values);
    const cfg = buildRemoteConfig(input.provider, input.values);
    const abort = new AbortController();
    const { signal } = abort;
    const login: LoginView & { abort: AbortController } = {
      name,
      provider: input.provider,
      status: browser ? 'starting' : 'verifying',
      authUrl: null,
      abort,
    };
    this.logins.set(name, login);
    this.notify();

    try {
      if (browser) {
        await this.signInWithBrowser(login, cfg, provider.configQuestions ?? []);
        login.status = 'verifying';
        this.notify();
      } else {
        const opt = { obscure: cfg.obscure, nonInteractive: true };
        await this.rclone.createRemote(name, cfg.type, cfg.parameters, opt, { signal });
      }
      await this.rclone.clearFsCache().catch(() => {});
      await this.rclone.stat(`${name}:`, '', { noMimeType: true }, { signal });
      if (signal.aborted) throw new Error('cancelled');
    } catch (err) {
      if (browser) await this.rclone.oauthStop().catch(() => {});
      await this.rclone.deleteRemote(name).catch(() => {});
      await this.rclone.clearFsCache().catch(() => {});
      this.logins.delete(name);
      this.notify();
      if (signal.aborted) return fail('cancelled', 'Login cancelled.');
      const detail = errorText(err);
      if (browser) return fail('auth', `There was an issue authenticating to ${provider.label}`, { detail });
      const code = rcloneErrorKind(detail) ?? 'auth';
      const body =
        input.provider === 'jottacloud' && code === 'auth'
          ? // Each token is good for one login, so a token that was used before
            // (or has expired) is turned down.
            'The personal login token wasn’t accepted. Tokens only work once, so generate a new one and try again.'
          : LOGIN_ERRORS[code];
      return fail(code, 'Unable to log in', { body, detail });
    }

    // Before the account shows up: from here on there's nothing left to cancel.
    this.logins.delete(name);
    await this.refreshRemotes();
    this.notify();
    void this.refreshRemoteUsage(name);
    void this.findGoogleEmail(name);
    return { ok: true, value: { name } };
  }

  /** Create the remote, sending the user to the provider's page in between. */
  private async signInWithBrowser(
    login: LoginView & { abort: AbortController },
    cfg: RcloneRemoteConfig,
    questions: readonly string[],
  ): Promise<void> {
    const { signal } = login.abort;
    if (this.platform.signInPage) cfg.parameters.config_template = this.platform.signInPage;
    let finished = false;
    const job = this.runRemoteConfig(login.name, cfg, questions, signal).finally(() => {
      finished = true;
    });
    job.catch(() => {});
    // Wait for rclone's OAuth server to come up, then send the user to it.
    while (!finished && !signal.aborted) {
      const status = await this.rclone.oauthStatus().catch(() => null);
      if (status?.status === 'running' && status.authUrl && !signal.aborted) {
        Object.assign(login, { status: 'waiting', authUrl: status.authUrl });
        this.notify();
        await this.platform.openAuthUrl(status.authUrl, login.provider);
        break;
      }
      await delay(300);
    }
    await job;
  }

  /**
   * Create a remote by answering rclone's config questions one at a time.
   * Left to answer them itself, rclone takes every default, and a step that
   * fails sends it back to an earlier question whose defaults lead to the
   * same failure, forever (#315). Here a failure ends the login instead, as
   * does a question that isn't in `expected` or is asked again.
   */
  private async runRemoteConfig(
    name: string,
    cfg: RcloneRemoteConfig,
    expected: readonly string[],
    signal: AbortSignal,
  ): Promise<void> {
    // The answers given up front ("config_*") aren't stored, so every step needs them.
    const choices = Object.fromEntries(Object.entries(cfg.parameters).filter(([k]) => k.startsWith('config_')));
    let out = (await this.rclone.createRemoteAsync(
      name,
      cfg.type,
      cfg.parameters,
      { obscure: cfg.obscure, nonInteractive: true },
      { signal },
    )) as RcloneConfigOut | null;
    const asked = new Set<string>();
    while (out) {
      if (out.Error) throw new Error(out.Error);
      if (!out.State) break;
      const question = out.Option?.Name ?? out.State;
      if (!expected.includes(question)) throw new Error(`rclone asked an unexpected question: ${question}`);
      if (asked.has(question)) throw new Error(`rclone asked ${question} again`);
      asked.add(question);
      const opt = { nonInteractive: true, continue: true, state: out.State, result: answerConfigQuestion(out.Option) };
      out = (await this.rclone.updateRemoteAsync(name, choices, opt, { signal })) as RcloneConfigOut | null;
    }
  }

  /** Cancel the login that's going on, if there is one. */
  async cancelLogin(): Promise<void> {
    const login = [...this.logins.values()].find((l) => l.status !== 'cancelled');
    if (!login) return;
    login.status = 'cancelled';
    login.abort.abort();
    await this.rclone.oauthStop().catch(() => {});
    this.notify();
  }

  async deleteRemote(name: string): Promise<void> {
    const folders = this.config.folders.filter((f) => f.remote === name);
    for (const f of folders) await this.engine.remove(f.id);
    this.config.folders = this.config.folders.filter((f) => f.remote !== name);
    this.config.remotes = this.config.remotes.filter((r) => r.name !== name);
    await this.saveConfig();
    await this.rclone.deleteRemote(name).catch((err) => this.log('warn', 'config/delete failed', err));
    await this.rclone.clearFsCache().catch(() => {});
    this.applyGoogleProject(name);
    this.refusedProjects.delete(name);
    this.googleEmails.delete(name);
    this.engine.forgetRemoteInfo(name);
    this.remoteConfigs.delete(name);
    this.usage.delete(name);
    this.notify();
  }

  async refreshRemoteUsage(name: string): Promise<void> {
    if (this.needsGoogleProject(name)) return;
    try {
      const about = await this.rclone.about(`${name}:`);
      this.usage.set(name, { used: about.used, total: about.total, free: about.free });
    } catch (err) {
      this.usage.set(name, null);
      if (googleProjectError(String(err))) {
        this.refusedProjects.set(name, Date.now());
        void this.findGoogleEmail(name);
      }
    }
    this.scheduleNotify();
  }

  /** Where folders are picked: an account, or this device's home folder for null. */
  private root(remote: string | null): string {
    return remote === null ? this.platform.localFs.homeDir : `${remote}:`;
  }

  /** Names of the folders directly inside `path` on a remote, or on this device for null (without hidden ones). */
  async listFolders(remote: string | null, path: string): Promise<string[]> {
    try {
      const items = await this.rclone.list(this.root(remote), normalizeRemotePath(path), {
        dirsOnly: true,
        noMimeType: true,
        noModTime: true,
      });
      return items
        .map((i) => i.Name)
        .filter((name) => remote !== null || !name.startsWith('.'))
        .sort((a, b) => a.localeCompare(b));
    } catch {
      return [];
    }
  }

  /** Make a folder on a remote, or on this device for null, and the folders above it that don't exist yet. */
  async createFolder(remote: string | null, path: string): Promise<ActionResult<{ path: string }>> {
    const folder = normalizeRemotePath(path);
    const name = baseName(folder);
    if (name === '' || name === '.' || name === '..') return fail('invalid', 'Enter a name for the folder');
    try {
      await this.rclone.mkdir(this.root(remote), folder);
    } catch (err) {
      return fail('mkdir', `Unable to create '${remote === null ? name : `/${folder}`}'`, {
        detail: errorText(err),
      });
    }
    return { ok: true, value: { path: folder } };
  }

  /**
   * Count a Google Drive account's requests against the user's own project,
   * from the file that `googleProjectSetupUrl` downloads, if Google accepts it.
   */
  async setGoogleProject(remote: string, clientFile: string): Promise<ActionResult<{ project: string }>> {
    const record = this.config.remotes.find((r) => r.name === remote);
    if (!record || record.provider !== 'gdrive')
      return fail('unknown-remote', `'${remote}' isn't a Google Drive account.`);
    // One at a time: they'd change the project under each other's requests.
    const running = this.projectSetups.get(record);
    if (running) return running;
    const setup = this.setUpGoogleProject(record, clientFile).finally(() => this.projectSetups.delete(record));
    this.projectSetups.set(record, setup);
    return setup;
  }

  private async setUpGoogleProject(
    record: RemoteRecord,
    clientFile: string,
  ): Promise<ActionResult<{ project: string }>> {
    const remote = record.name;
    const project = parseGoogleClientFile(clientFile);
    if (!project) {
      return fail('invalid', 'That isn’t the file Google’s setup downloads', {
        body: 'Choose the file that starts with “client_secret_”, which Google downloads when you click Download JSON.',
      });
    }

    // Try the project before keeping it.
    const previous = record.googleProject;
    const tryProject = async (p?: string) => {
      this.applyGoogleProject(remote, p);
      await this.rclone.clearFsCache().catch(() => {});
    };
    await tryProject(project);
    let about;
    try {
      about = await this.askGoogle(record);
      record.googleProject = project;
      await this.saveConfig();
    } catch (err) {
      record.googleProject = previous;
      await tryProject(previous);
      const detail = errorText(err);
      if (about) {
        const body = 'Check that your disk isn’t full, then choose the file again.';
        return fail('storage', 'Unable to save the setup', { body, detail });
      }
      const body = googleProjectError(detail) ?? 'Check your internet connection and try again.';
      return fail('google-project', 'That Didn’t Work', { body, detail });
    }
    this.refusedProjects.delete(remote);
    this.usage.set(remote, { used: about.used, total: about.total, free: about.free });
    for (const folder of this.config.folders) {
      if (folder.remote === remote) this.engine.add({ ...folder });
    }
    // Folders that were there already are waiting for their next check.
    this.engine.syncAll(remote);
    this.notify();
    return { ok: true, value: { project } };
  }

  // --- folders ---------------------------------------------------------------

  async addFolder(input: AddFolderInput): Promise<ActionResult<{ id: string }>> {
    const fs = this.platform.localFs;
    const rawLocal = input.localPath.trim();
    if (!rawLocal.startsWith('/') && !rawLocal.startsWith('~')) {
      return fail('local-relative', 'Enter the full path of the local folder', {
        body: 'The path needs to start with “/” or “~”.',
      });
    }
    const localPath = normalizeLocalPath(rawLocal.startsWith('~') ? rawLocal.replace(/^~/, fs.homeDir) : rawLocal);
    const remotePath = normalizeRemotePath(input.remotePath);
    const remote = input.remote;

    if (!this.remoteConfigs.has(remote)) {
      return fail('unknown-remote', `The remote '${remote}' is missing from rclone's configuration.`);
    }
    if (this.needsGoogleProject(remote)) {
      return fail('google-project', 'Google Drive needs a one-time setup first');
    }
    const stat = await fs.stat(localPath);
    if (!stat) return fail('local-missing', "The local folder doesn't exist");
    if (!stat.isDir) return fail('local-not-dir', 'The local path is a file, not a folder');
    if (localPath === '/') return fail('local-root', "The root folder can't be synced.");

    for (const f of this.config.folders) {
      if (f.localPath === localPath && f.remote === remote && f.remotePath === remotePath) {
        return fail('duplicate', 'These folders are already being synced');
      }
      if (isWithin(localPath, f.localPath) || isWithin(f.localPath, localPath)) {
        return fail(
          'local-overlap',
          `'${formatLocalPath(localPath, fs.homeDir)}' overlaps with a folder that is already being synced.`,
          { body: "Synced folders can't be inside one another." },
        );
      }
      if (f.remote === remote && (isWithin(remotePath, f.remotePath) || isWithin(f.remotePath, remotePath))) {
        return fail('remote-overlap', `'/${remotePath}' overlaps with a remote folder that is already being synced.`, {
          body: "Synced folders can't be inside one another.",
        });
      }
    }

    const abort = new AbortController();
    const { signal } = abort;
    this.addingFolder = abort;
    try {
      const item =
        remotePath === ''
          ? { IsDir: true }
          : await this.rclone.stat(`${remote}:`, remotePath, { noMimeType: true }, { signal });
      if (!item) {
        await this.rclone.mkdir(`${remote}:`, remotePath, { signal });
      } else if (!item.IsDir) {
        return fail('remote-not-dir', 'The remote path is a file, not a folder');
      }
      signal.throwIfAborted();
    } catch (err) {
      if (signal.aborted) return fail('cancelled', 'Adding the folder was cancelled.');
      return fail('remote-check', 'Unable to check the remote folder', {
        detail: errorText(err),
      });
    } finally {
      if (this.addingFolder === abort) this.addingFolder = null;
    }

    const record: FolderRecord = {
      id: nanoid(10),
      remote,
      localPath,
      remotePath,
      addedAt: Date.now(),
    };
    this.config.folders.push(record);
    await this.saveConfig();
    this.engine.add({ ...record });
    this.notify();
    return { ok: true, value: { id: record.id } };
  }

  /** Cancel adding a folder, if one is being added. A folder already made for it on the server stays. */
  async cancelAddFolder(): Promise<void> {
    this.addingFolder?.abort();
  }

  async removeFolder(id: string): Promise<void> {
    await this.engine.remove(id);
    this.config.folders = this.config.folders.filter((f) => f.id !== id);
    await this.saveConfig();
    this.notify();
  }

  async setFolderPaused(id: string, paused: boolean): Promise<void> {
    const record = this.config.folders.find((f) => f.id === id);
    if (!record) return;
    record.paused = paused || undefined;
    await this.saveConfig();
    this.engine.get(id)?.setPaused(paused);
    if (!paused) this.engine.requestSync(id, 0);
    this.notify();
  }

  private folderRecord(id: string): FolderRecord {
    const record = this.config.folders.find((f) => f.id === id);
    if (!record) throw new Error(`Unknown folder '${id}'`);
    return record;
  }

  async getExclusions(id: string): Promise<string[]> {
    const record = this.folderRecord(id);
    const text = await this.platform.localFs.readTextFile(joinPath(record.localPath, EXCLUSION_FILE_NAME));
    return parseExclusionFile(text ?? '');
  }

  async setExclusions(id: string, patterns: string[]): Promise<void> {
    const record = this.folderRecord(id);
    await this.platform.localFs.writeTextFile(
      joinPath(record.localPath, EXCLUSION_FILE_NAME),
      serializeExclusionFile(patterns),
    );
    this.engine.requestSync(id, 300);
  }

  async dismissIssue(folderId: string, issueId: string): Promise<void> {
    this.engine.get(folderId)?.dismissIssue(issueId);
    this.notify();
  }

  async inspectConflict(
    folderId: string,
    path: string,
  ): Promise<{ local: ItemState | null; remote: ItemState | null }> {
    const folder = this.engine.get(folderId);
    if (!folder) throw new Error(`Unknown folder '${folderId}'`);
    return folder.inspect(path);
  }

  async resolveConflict(
    folderId: string,
    path: string,
    choice: ConflictChoice,
  ): Promise<ActionResult<ConflictResolution>> {
    const folder = this.engine.get(folderId);
    if (!folder) return fail('unknown-folder', `Unknown folder '${folderId}'`);
    try {
      const result = await folder.resolveConflict(path, choice);
      this.engine.requestSync(folderId, 250);
      return { ok: true, value: result };
    } catch (err) {
      return fail('resolve', `Unable to resolve the conflict for '${path}'.`, {
        detail: errorText(err),
      });
    }
  }

  async resolveMassDeletion(folderId: string, side: Side, choice: 'delete' | 'restore'): Promise<void> {
    await this.engine.get(folderId)?.resolveMassDeletion(side, choice);
    this.engine.requestSync(folderId, 0);
  }

  async syncNow(folderId?: string): Promise<void> {
    if (folderId) this.engine.requestSync(folderId, 0);
    else this.engine.syncAll();
  }

  /** Sync every folder of one remote. */
  async syncRemote(name: string): Promise<void> {
    this.engine.syncAll(name);
  }
}
