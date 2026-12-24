import { googleProjectError } from '../google-project.ts';
import type {
  RcloneAbout,
  RcloneConfigCreateOptions,
  RcloneErrorBody,
  RcloneFsInfo,
  RcloneJobStatus,
  RcloneListItem,
  RcloneListOptions,
  RcloneOAuthStatus,
  RcloneStats,
  RcloneVersion,
} from './types.ts';

/** Error raised for failed rc calls (HTTP error status or transport failure). */
export class RcloneError extends Error {
  /** rc method that failed, e.g. `operations/list`. */
  readonly method: string;
  /** HTTP status code, or 0 for transport failures (rclone unreachable). */
  readonly status: number;

  constructor(method: string, message: string, status: number) {
    super(message);
    this.name = 'RcloneError';
    this.method = method;
    this.status = status;
  }

  /** Whether this is a "not found" type error (missing file or directory). */
  get isNotFound(): boolean {
    // Google says a deleted project is "not found": that's no word on the file.
    if (googleProjectError(this.message)) return false;
    return (
      this.status === 404 ||
      /directory not found|object not found|file not found|not found|no such file/i.test(this.message)
    );
  }

  /**
   * Whether a listed directory doesn't exist: rclone's fs.ErrorDirNotFound,
   * which every backend returns for that, rather than any "not found".
   */
  get isDirNotFound(): boolean {
    return /\bdirectory not found\b/i.test(this.message);
  }

  /** Whether rclone itself could not be reached. */
  get isTransport(): boolean {
    return this.status === 0;
  }

  /** Whether the failure looks like a connectivity problem with the remote. */
  get isConnectivity(): boolean {
    return this.isTransport || CONNECTIVITY.test(this.message);
  }
}

const CONNECTIVITY =
  /dial tcp|connection refused|no such host|name resolution|network is unreachable|i\/o timeout|timeout|connection reset|EOF|TLS handshake|tls:|couldn't connect|failed to connect/i;

/** What went wrong with an account, by rclone's words for it. The first that matches. */
const KINDS = [
  ['tls', /x509|certificate|\btls\b/i],
  ['connect', CONNECTIVITY],
  ['not-found', /directory not found|404 not found/i],
  ['2fa', /2FA|two.?factor/i],
  // Only what's surely about signing in: a 403 can also be a quota, and a file can be called "login".
  [
    'auth',
    /invalid_grant|couldn't fetch token|token (has |is )?expired|empty token|unauthori[sz]ed|unauthenticated|(invalid|expired)[ _]?(access|authentication)[ _]?token|invalid credentials/i,
  ],
] as const;

export type RcloneErrorKind = (typeof KINDS)[number][0];

export function rcloneErrorKind(message: string): RcloneErrorKind | null {
  return KINDS.find(([, pattern]) => pattern.test(message))?.[0] ?? null;
}

export interface RcloneClientOptions {
  /** Base URL of the rc server, e.g. `http://127.0.0.1:5572/`. */
  url: string;
  user?: string;
  pass?: string;
  /** Custom fetch implementation (React Native, tests, …). Defaults to global fetch. */
  fetch?: typeof fetch;
}

export interface CallOptions {
  signal?: AbortSignal;
}

/** Between looks at an async job, in ms. */
const JOB_POLL_INTERVAL = 250;

export const errorText = (err: unknown): string => (err instanceof Error ? err.message : String(err));

export function delay(ms: number, signal?: AbortSignal): Promise<void> {
  return new Promise((resolve, reject) => {
    if (signal?.aborted) {
      reject(signal.reason ?? new Error('Aborted'));
      return;
    }
    const timer = setTimeout(() => {
      signal?.removeEventListener('abort', onAbort);
      resolve();
    }, ms);
    const onAbort = () => {
      clearTimeout(timer);
      reject(signal?.reason ?? new Error('Aborted'));
    };
    signal?.addEventListener('abort', onAbort, { once: true });
  });
}

/**
 * Thin, typed client for the rclone rc HTTP API.
 *
 * Works anywhere `fetch` exists (Node, Electron, browsers, React Native), so
 * the same client can drive a local `rclone rcd`, an embedded librclone
 * bridge exposing the rc API over HTTP, or a remote rclone instance.
 */
export class RcloneClient {
  readonly url: string;
  private readonly authHeader?: string;
  private readonly fetchImpl: typeof fetch;
  private readonly remoteHeaders = new Map<string, { Key: string; Value: string }[]>();

  constructor(options: RcloneClientOptions) {
    this.url = options.url.endsWith('/') ? options.url : `${options.url}/`;
    if (options.user !== undefined || options.pass !== undefined) {
      this.authHeader = `Basic ${btoa(`${options.user ?? ''}:${options.pass ?? ''}`)}`;
    }
    this.fetchImpl = options.fetch ?? globalThis.fetch.bind(globalThis);
  }

  /**
   * Send these HTTP headers with every request rclone makes to a remote. rclone
   * has no setting for that, so each call that names the remote carries them.
   * rclone keeps using the old ones until `clearFsCache`.
   */
  setRemoteHeaders(remote: string, headers: Record<string, string>): void {
    this.remoteHeaders.set(
      remote,
      Object.entries(headers).map(([Key, Value]) => ({ Key, Value })),
    );
  }

  /** Call any rc method. */
  async call<T = unknown>(method: string, params: Record<string, unknown> = {}, options: CallOptions = {}): Promise<T> {
    const Headers = [params.fs, params.srcFs, params.dstFs].flatMap(
      (fs) => (typeof fs === 'string' && this.remoteHeaders.get(fs.split(/[:,]/)[0]!)) || [],
    );
    if (Headers.length > 0) params = { ...params, _config: { Headers } };
    const headers: Record<string, string> = { 'Content-Type': 'application/json' };
    if (this.authHeader) headers.Authorization = this.authHeader;

    let response: Response;
    try {
      response = await this.fetchImpl(this.url + method, {
        method: 'POST',
        headers,
        body: JSON.stringify(params),
        signal: options.signal,
      });
    } catch (err) {
      if (options.signal?.aborted) throw err;
      throw new RcloneError(method, `Unable to reach rclone: ${errorText(err)}`, 0);
    }

    const text = await response.text();
    let body: unknown;
    try {
      body = text === '' ? {} : JSON.parse(text);
    } catch {
      body = { error: text };
    }

    if (!response.ok) {
      const errorBody = body as Partial<RcloneErrorBody>;
      throw new RcloneError(method, errorBody.error ?? `HTTP ${response.status}`, response.status);
    }
    return body as T;
  }

  /**
   * Run a method as an async job (`_async: true`) and wait for it to finish,
   * polling `job/status`. Aborting the signal stops the job.
   */
  async callAsync<T = unknown>(
    method: string,
    params: Record<string, unknown> = {},
    options: CallOptions = {},
  ): Promise<T> {
    const start = await this.call<{ jobid: number }>(method, { ...params, _async: true }, options);
    const jobid = start.jobid;

    const onAbort = () => {
      void this.call('job/stop', { jobid }).catch(() => {});
    };
    options.signal?.addEventListener('abort', onAbort, { once: true });

    try {
      for (;;) {
        const status = await this.call<RcloneJobStatus>('job/status', { jobid });
        if (status.finished) {
          if (!status.success) {
            throw new RcloneError(method, status.error || 'Job failed', 500);
          }
          return status.output as T;
        }
        await delay(JOB_POLL_INTERVAL, options.signal);
      }
    } finally {
      options.signal?.removeEventListener('abort', onAbort);
    }
  }

  // --- core -------------------------------------------------------------

  version(): Promise<RcloneVersion> {
    return this.call('core/version');
  }

  /** Wait for rclone to answer, up to `timeout` ms after it was started. */
  async waitUntilReady(timeout: number): Promise<void> {
    const deadline = Date.now() + timeout;
    for (;;) {
      try {
        await this.call('rc/noop');
        return;
      } catch (err) {
        if (Date.now() > deadline) throw new Error(`rclone did not start in time: ${String(err)}`);
        await delay(100);
      }
    }
  }

  async listMethods(): Promise<string[]> {
    const res = await this.call<{ commands: Array<{ Path: string }> }>('rc/list');
    return res.commands.map((c) => c.Path);
  }

  stats(group?: string): Promise<RcloneStats> {
    return this.call('core/stats', group ? { group } : {});
  }

  deleteStats(group: string): Promise<unknown> {
    return this.call('core/stats-delete', { group });
  }

  quit(): Promise<unknown> {
    return this.call('core/quit');
  }

  clearFsCache(): Promise<unknown> {
    return this.call('fscache/clear');
  }

  // --- config -----------------------------------------------------------

  getRemote(name: string): Promise<Record<string, string>> {
    return this.call('config/get', { name });
  }

  async dumpConfig(): Promise<Record<string, Record<string, string>>> {
    return this.call('config/dump');
  }

  createRemote(
    name: string,
    type: string,
    parameters: Record<string, unknown>,
    opt: RcloneConfigCreateOptions = {},
    options: CallOptions = {},
  ): Promise<unknown> {
    return this.call('config/create', { name, type, parameters, opt }, options);
  }

  /** Create a remote as an async job (needed for OAuth flows, which block until authorised). */
  createRemoteAsync(
    name: string,
    type: string,
    parameters: Record<string, unknown>,
    opt: RcloneConfigCreateOptions = {},
    options: CallOptions = {},
  ): Promise<unknown> {
    return this.callAsync('config/create', { name, type, parameters, opt }, options);
  }

  /** Update a remote as an async job (a config step can block on an OAuth flow). */
  updateRemoteAsync(
    name: string,
    parameters: Record<string, unknown>,
    opt: RcloneConfigCreateOptions = {},
    options: CallOptions = {},
  ): Promise<unknown> {
    return this.callAsync('config/update', { name, parameters, opt }, options);
  }

  deleteRemote(name: string): Promise<unknown> {
    return this.call('config/delete', { name });
  }

  oauthStatus(): Promise<RcloneOAuthStatus> {
    return this.call('config/oauthstatus');
  }

  oauthStop(): Promise<unknown> {
    return this.call('config/oauthstop');
  }

  // --- operations -------------------------------------------------------

  async list(
    fs: string,
    remote: string,
    opt: RcloneListOptions = {},
    options: CallOptions = {},
  ): Promise<RcloneListItem[]> {
    const res = await this.call<{ list: RcloneListItem[] }>('operations/list', { fs, remote, opt }, options);
    return res.list ?? [];
  }

  async stat(
    fs: string,
    remote: string,
    opt: RcloneListOptions = {},
    options: CallOptions = {},
  ): Promise<RcloneListItem | null> {
    const res = await this.call<{ item: RcloneListItem | null }>('operations/stat', { fs, remote, opt }, options);
    return res.item ?? null;
  }

  fsInfo(fs: string, options: CallOptions = {}): Promise<RcloneFsInfo> {
    return this.call('operations/fsinfo', { fs }, options);
  }

  about(fs: string, options: CallOptions = {}): Promise<RcloneAbout> {
    return this.call('operations/about', { fs }, options);
  }

  mkdir(fs: string, remote: string, options: CallOptions = {}): Promise<unknown> {
    return this.call('operations/mkdir', { fs, remote }, options);
  }

  /** Remove an empty directory. Fails when the directory is not empty. */
  rmdir(fs: string, remote: string, options: CallOptions = {}): Promise<unknown> {
    return this.call('operations/rmdir', { fs, remote }, options);
  }

  /** Remove a directory and all of its contents. */
  purge(fs: string, remote: string, options: CallOptions = {}): Promise<unknown> {
    return this.call('operations/purge', { fs, remote }, options);
  }

  deleteFile(fs: string, remote: string, options: CallOptions = {}): Promise<unknown> {
    return this.call('operations/deletefile', { fs, remote }, options);
  }

  /**
   * Copy one file. `group` puts the transfer in a stats group so progress can
   * be read from `core/stats`. Aborting the signal cancels the transfer.
   */
  copyFile(
    srcFs: string,
    srcRemote: string,
    dstFs: string,
    dstRemote: string,
    options: CallOptions & { group?: string } = {},
  ): Promise<unknown> {
    return this.call(
      'operations/copyfile',
      { srcFs, srcRemote, dstFs, dstRemote, ...(options.group ? { _group: options.group } : {}) },
      { signal: options.signal },
    );
  }

  /** Move (rename) one file, possibly across remotes. */
  moveFile(
    srcFs: string,
    srcRemote: string,
    dstFs: string,
    dstRemote: string,
    options: CallOptions & { group?: string } = {},
  ): Promise<unknown> {
    return this.call(
      'operations/movefile',
      { srcFs, srcRemote, dstFs, dstRemote, ...(options.group ? { _group: options.group } : {}) },
      { signal: options.signal },
    );
  }

  /**
   * Hash a single file. With `download`, rclone downloads the file and hashes
   * it locally, which works even when the backend has no native hashes.
   */
  async hashFile(
    fs: string,
    remote: string,
    hashType: string,
    options: CallOptions & { download?: boolean } = {},
  ): Promise<string> {
    const res = await this.call<{ hash: string }>(
      'operations/hashsumfile',
      { fs, remote, hashType, ...(options.download ? { download: true } : {}) },
      { signal: options.signal },
    );
    return res.hash;
  }
}
