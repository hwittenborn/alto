import { type AltoState, type FolderRuntime, initialState, type SyncIssue } from '@alto/core';
import { beforeEach, expect, test, vi } from 'vitest';
import { native } from '../src/native';
import { createNotices } from '../src/notices';

vi.mock('../src/native', () => ({ native: { showNotice: vi.fn(), cancelNotice: vi.fn() } }));

const CONFLICT: SyncIssue = {
  id: 'conflict:a.txt',
  kind: 'conflict',
  path: 'a.txt',
  reason: 'both-modified',
  local: null,
  remote: null,
  detectedAt: 1,
};

function stateWith(runtime: Partial<FolderRuntime>, ready = true): AltoState {
  const folder = {
    id: 'docs',
    remote: 'nas',
    localPath: '/sdcard/Documents',
    remotePath: 'Documents',
    addedAt: 1,
    runtime: { phase: 'idle', message: null, lastCheckedAt: null, progress: null, issues: [], ...runtime },
  } satisfies AltoState['folders'][number];
  return { ...initialState('/sdcard', 'phone'), ready, folders: ready ? [folder] : [] };
}

beforeEach(() => void vi.clearAllMocks());

test('takes back notifications from before Alto was closed, once a check finds nothing', () => {
  const update = createNotices();
  update(stateWith({}, false));
  update(stateWith({}));
  update(stateWith({ phase: 'checking' }));
  // Not known yet: it may still need the user.
  expect(native.cancelNotice).not.toHaveBeenCalled();
  update(stateWith({ lastCheckedAt: 1 }));
  expect(vi.mocked(native.cancelNotice).mock.calls).toEqual([['folder:docs'], ['account:nas']]);
  update(stateWith({ lastCheckedAt: 2 }));
  expect(native.cancelNotice).toHaveBeenCalledTimes(2);
});

test('keeps a notification for what still needs the user', () => {
  const update = createNotices();
  update(stateWith({}));
  update(stateWith({ lastCheckedAt: 1, issues: [CONFLICT] }));
  expect(native.showNotice).toHaveBeenCalledOnce();
  expect(native.cancelNotice).not.toHaveBeenCalledWith('folder:docs');
  update(stateWith({ lastCheckedAt: 2 }));
  expect(native.cancelNotice).toHaveBeenCalledWith('folder:docs');
});

test('keeps a sign-in notification until the account works again', () => {
  const update = createNotices();
  update(stateWith({ phase: 'error', message: 'invalid_grant', lastCheckedAt: 1 }));
  expect(native.showNotice).toHaveBeenCalledOnce();
  update(stateWith({ phase: 'checking', lastCheckedAt: 1 }));
  expect(native.cancelNotice).not.toHaveBeenCalledWith('account:nas');
  update(stateWith({ lastCheckedAt: 2 }));
  expect(native.cancelNotice).toHaveBeenCalledWith('account:nas');
});

test('keeps a Google Drive setup notification until the setup is done', () => {
  const withDrive = (needsGoogleProject: boolean, runtime: Partial<FolderRuntime> = {}): AltoState => ({
    ...stateWith(runtime),
    remotes: [{ name: 'nas', provider: 'gdrive', needsGoogleProject } as AltoState['remotes'][number]],
  });
  const update = createNotices();
  update(withDrive(true));
  expect(native.showNotice).toHaveBeenCalledOnce();
  expect(native.cancelNotice).not.toHaveBeenCalled();
  update(withDrive(false));
  expect(native.cancelNotice).toHaveBeenCalledWith('setup:nas');

  // From before Alto was closed: it stays until a check finds nothing.
  vi.clearAllMocks();
  const updateAgain = createNotices();
  updateAgain(withDrive(false));
  expect(native.cancelNotice).not.toHaveBeenCalled();
  updateAgain(withDrive(false, { lastCheckedAt: 1 }));
  expect(native.cancelNotice).toHaveBeenCalledWith('setup:nas');
});
