import type { Alto } from './alto.ts';
import type { ProviderId, ProviderValues } from './providers.ts';
import type { FolderRecord } from './storage.ts';
import type { FolderRuntime } from './sync/folder.ts';

export interface RemoteUsage {
  used?: number;
  total?: number;
  free?: number;
}

export interface RemoteView {
  name: string;
  provider: ProviderId | null;
  /** Short account description (`alice@cloud.example.com`), when known. */
  account: string | null;
  usage: RemoteUsage | null;
  /** A Google Drive account that doesn't sync until it has a project (see `setGoogleProject`). */
  needsGoogleProject?: boolean;
  /** The email of a Google Drive account that needs a project, once it's known. */
  googleEmail?: string;
}

export interface FolderView extends FolderRecord {
  runtime: FolderRuntime;
}

export type LoginStatus = 'starting' | 'waiting' | 'verifying' | 'cancelled';

/** A login in progress. */
export interface LoginView {
  name: string;
  provider: ProviderId;
  status: LoginStatus;
  /** The provider's page, once it's open in the browser. */
  authUrl: string | null;
}

export type OverallKind = 'loading' | 'syncing' | 'paused' | 'warning' | 'done' | 'offline';

export interface OverallStatus {
  kind: OverallKind;
  /** Number of issues across all folders. */
  issues: number;
  /** Human readable summary (tray tooltip, etc). */
  message: string;
  /**
   * The oldest of the folders' last checks (paused folders aside): every folder
   * has been compared with its server since. Null until each has been.
   */
  lastCheckedAt: number | null;
}

export interface AltoState {
  /** Increases with every change; lets remote clients order replies after the state they caused. */
  revision: number;
  ready: boolean;
  /** Fatal startup error, if any. */
  error: string | null;
  rcloneVersion: string | null;
  homeDir: string;
  hostName: string;
  remotes: RemoteView[];
  folders: FolderView[];
  logins: LoginView[];
  /** Why syncing is held off ("Waiting for Wi-Fi"), or null. */
  held: string | null;
  overall: OverallStatus;
}

export interface ActionError {
  /** Machine readable code (e.g. `remote-missing`, `auth`, `connect`). */
  code: string;
  /** Headline. */
  message: string;
  /** Explanation, shown below the headline. */
  body?: string;
  /** Raw technical error text (e.g. from rclone), for a details view. */
  detail?: string;
}

export type ActionResult<T = void> = { ok: true; value: T } | { ok: false; error: ActionError };

export interface CreateRemoteInput {
  provider: ProviderId;
  name: string;
  values: ProviderValues;
}

export interface AddFolderInput {
  remote: string;
  localPath: string;
  /** Created when it doesn't exist yet. */
  remotePath: string;
}

/** The commands apps can give `Alto`, in-process or over IPC with `createAltoClient`. */
export const ALTO_API_METHODS = [
  'createRemote',
  'cancelLogin',
  'deleteRemote',
  'refreshRemoteUsage',
  'listFolders',
  'createFolder',
  'addFolder',
  'cancelAddFolder',
  'removeFolder',
  'setFolderPaused',
  'getExclusions',
  'setExclusions',
  'dismissIssue',
  'inspectConflict',
  'resolveConflict',
  'resolveMassDeletion',
  'syncNow',
  'syncRemote',
  'setGoogleProject',
] as const satisfies ReadonlyArray<keyof Alto>;

export type AltoApiMethod = (typeof ALTO_API_METHODS)[number];
export type AltoApi = Pick<Alto, AltoApiMethod>;

export function initialState(homeDir = '', hostName = ''): AltoState {
  return {
    revision: 0,
    ready: false,
    error: null,
    rcloneVersion: null,
    homeDir,
    hostName,
    remotes: [],
    folders: [],
    logins: [],
    held: null,
    overall: { kind: 'loading', issues: 0, message: '', lastCheckedAt: null },
  };
}
