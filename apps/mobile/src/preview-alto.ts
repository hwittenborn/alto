/**
 * A pretend Alto with sample accounts, to work on the screens in Expo Go,
 * which can't run rclone. It answers over the same `AltoTransport` a real one
 * would, so the screens don't know the difference.
 */
import {
  type AddFolderInput,
  type AltoApiMethod,
  type AltoState,
  baseName,
  type BrowserLoginInput,
  createAltoClient,
  type FolderView,
  initialState,
  normalizeRemotePath,
  overallStatus,
  type SyncIssue,
} from '@alto/core';

const HOME = '/storage/emulated/0';
const GB = 1000 ** 3;
const MINUTE = 60_000;

const state: AltoState = { ...initialState(HOME, 'phone'), ready: true, rcloneVersion: 'preview' };
const exclusions = new Map<string, string[]>();
const listeners = new Set<(state: AltoState) => void>();
const timers = new Map<string, ReturnType<typeof setTimeout>>();

/** Folders inside each folder, on the phone (by full path) and on every server (by path). */
const localFolders = new Map<string, string[]>([
  [HOME, ['DCIM', 'Documents', 'Download', 'Movies', 'Music', 'Pictures']],
  [`${HOME}/DCIM`, ['Camera', 'Screenshots']],
  [`${HOME}/Pictures`, ['Wallpapers']],
]);
const remoteFolders = new Map<string, string[]>([
  ['', ['Documents', 'Music', 'Photos', 'Shared', 'Work']],
  ['Shared', ['Family', 'Recipes']],
  ['Work', ['2025', '2026']],
]);

/** The folders directly inside a folder on the phone. Not Alto's API: a real app reads them itself. */
export async function listLocalFolders(path: string): Promise<string[]> {
  return localFolders.get(path) ?? [];
}

const wait = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms));

/** A copy, so the store never shares objects with this. */
const snapshot = () => JSON.parse(JSON.stringify(state)) as AltoState;

function emit(): void {
  state.revision++;
  state.overall = overallStatus(state.folders);
  for (const listener of listeners) listener(snapshot());
}

function addFolder(id: string, remote: string, local: string, remotePath: string, issues: SyncIssue[] = []): void {
  state.folders.push({
    id,
    remote,
    localPath: `${HOME}/${local}`,
    remotePath,
    addedAt: Date.now(),
    runtime: { phase: 'idle', message: null, lastCheckedAt: Date.now() - 2 * MINUTE, progress: null, issues },
  });
}

state.remotes = [
  { name: 'Google Drive', provider: 'gdrive', account: 'you@gmail.com', usage: { used: 9.4 * GB, total: 15 * GB } },
  {
    name: 'Nextcloud',
    provider: 'nextcloud',
    account: 'you@cloud.example.com',
    usage: { used: 41 * GB, total: 100 * GB },
  },
];
addFolder('documents', 'Google Drive', 'Documents', 'Documents', [
  {
    id: 'conflict:Thesis draft.odt',
    kind: 'conflict',
    path: 'Thesis draft.odt',
    reason: 'both-modified',
    local: { isDir: false, size: 2_480_000, mtime: Date.now() - 50 * MINUTE },
    remote: { isDir: false, size: 2_512_000, mtime: Date.now() - 20 * MINUTE },
    detectedAt: Date.now(),
  },
]);
addFolder('camera', 'Google Drive', 'DCIM/Camera', 'Photos');
addFolder('music', 'Nextcloud', 'Music', 'Music');
addFolder('recipes', 'Nextcloud', 'Documents-shared/Recipes', 'Shared/Recipes', [
  { id: 'mass-deletion:local', kind: 'mass-deletion', side: 'local', count: 42, total: 60, detectedAt: Date.now() },
]);
exclusions.set('documents', ['*.tmp', '.trash/']);

function find(id: unknown): FolderView {
  const folder = state.folders.find((f) => f.id === id);
  if (!folder) throw new Error(`Unknown folder '${String(id)}'`);
  return folder;
}

function stop(id: string): void {
  clearTimeout(timers.get(id));
  timers.delete(id);
}

/** Check, then "upload" a few files. */
function sync(folder: FolderView): void {
  if (folder.runtime.phase === 'paused') return;
  stop(folder.id);
  const total = 12;
  const size = 3_400_000;
  let done = 0;
  folder.runtime.phase = 'checking';
  emit();
  const step = () => {
    if (done === total) {
      Object.assign(folder.runtime, { phase: 'idle', progress: null, lastCheckedAt: Date.now() });
      stop(folder.id);
    } else {
      folder.runtime.phase = 'syncing';
      folder.runtime.progress = {
        done,
        total,
        current: [{ op: 'upload', path: `IMG_${2041 + done}.jpg` }],
        bytesDone: done * size,
        bytesTotal: total * size,
        speed: 6_800_000,
      };
      done++;
      timers.set(folder.id, setTimeout(step, 500));
    }
    emit();
  };
  timers.set(folder.id, setTimeout(step, 1000));
}

function dropIssue(folderId: unknown, matches: (issue: SyncIssue) => boolean): void {
  const { runtime } = find(folderId);
  runtime.issues = runtime.issues.filter((issue) => !matches(issue));
}

function addRemote({ name, provider }: BrowserLoginInput) {
  state.remotes.push({ name, provider, account: 'you@example.com', usage: { used: 2 * GB, total: 10 * GB } });
  return { ok: true, value: { name } };
}

/** A browser login, without the browser: it "finishes" by itself after a few seconds. */
async function login(input: BrowserLoginInput) {
  const view: AltoState['logins'][number] = {
    name: input.name,
    provider: input.provider,
    status: 'waiting',
    authUrl: null,
    error: null,
  };
  state.logins = [view];
  emit();
  for (let i = 0; i < 20 && state.logins.includes(view); i++) await wait(200);
  if (!state.logins.includes(view)) return { ok: false, error: { code: 'cancelled', message: 'Login cancelled.' } };
  view.status = 'verifying';
  emit();
  await wait(1000);
  state.logins = [];
  return addRemote(input);
}

function startFolder({ remote, localPath, remotePath }: AddFolderInput) {
  const path = normalizeRemotePath(remotePath);
  if (state.folders.some((f) => f.localPath === localPath)) {
    const body = 'Choose a different folder on this phone.';
    return {
      ok: false,
      error: { code: 'duplicate', message: `'${baseName(localPath)}' is already being synced`, body },
    };
  }
  const id = `folder-${Date.now()}`;
  addFolder(id, remote, localPath.slice(HOME.length + 1), path);
  sync(find(id));
  return { ok: true, value: { id } };
}

function removeFolders(matches: (folder: FolderView) => boolean): void {
  for (const folder of state.folders.filter(matches)) stop(folder.id);
  state.folders = state.folders.filter((f) => !matches(f));
}

async function run(method: AltoApiMethod, args: unknown[]): Promise<unknown> {
  switch (method) {
    case 'createRemote':
      await wait(1200);
      return addRemote(args[0] as BrowserLoginInput);
    case 'loginWithBrowser':
      return login(args[0] as BrowserLoginInput);
    case 'cancelLogin':
      state.logins = [];
      return undefined;
    case 'deleteRemote':
      removeFolders((f) => f.remote === args[0]);
      state.remotes = state.remotes.filter((r) => r.name !== args[0]);
      return undefined;
    case 'listRemoteFolders':
      await wait(400);
      return remoteFolders.get(args[1] as string) ?? [];
    case 'createRemoteFolder': {
      const path = normalizeRemotePath(args[1] as string);
      const parent = path.split('/').slice(0, -1).join('/');
      remoteFolders.set(parent, [...(remoteFolders.get(parent) ?? []), baseName(path)].sort());
      return { ok: true, value: { path } };
    }
    case 'addFolder':
      return startFolder(args[0] as AddFolderInput);
    case 'removeFolder':
      removeFolders((f) => f.id === args[0]);
      return undefined;
    case 'syncNow':
      for (const folder of args[0] === undefined ? state.folders : [find(args[0])]) sync(folder);
      return undefined;
    case 'setFolderPaused': {
      const folder = find(args[0]);
      stop(folder.id);
      Object.assign(folder.runtime, { phase: args[1] ? 'paused' : 'idle', progress: null });
      return undefined;
    }
    case 'getExclusions':
      return exclusions.get(args[0] as string) ?? [];
    case 'setExclusions':
      exclusions.set(args[0] as string, args[1] as string[]);
      return undefined;
    case 'dismissIssue':
      dropIssue(args[0], (issue) => issue.id === args[1]);
      return undefined;
    case 'resolveConflict':
      dropIssue(args[0], (issue) => issue.kind === 'conflict' && issue.path === args[1]);
      return { ok: true, value: { outcome: 'resolved' } };
    case 'resolveMassDeletion':
      dropIssue(args[0], (issue) => issue.kind === 'mass-deletion' && issue.side === args[1]);
      return undefined;
    default:
      throw new Error(`The preview doesn't support ${method}`);
  }
}

export function createPreviewAlto() {
  emit();
  return createAltoClient({
    invoke: async (method, args) => {
      const value = await run(method, args);
      emit();
      return { value, revision: state.revision };
    },
    getState: async () => snapshot(),
    onState: (listener) => {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
  });
}
