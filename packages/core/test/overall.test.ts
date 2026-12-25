import { describe, expect, it } from 'vitest';
import { overallStatus } from '../src/describe.ts';
import type { FolderView } from '../src/state.ts';
import type { FolderRuntime } from '../src/sync/folder.ts';

let ids = 0;
function folder(runtime: Partial<FolderRuntime>, record: Partial<FolderView> = {}): FolderView {
  const id = `f${++ids}`;
  return {
    id,
    remote: 'nas',
    localPath: `/home/me/${id}`,
    remotePath: id,
    addedAt: 1,
    ...record,
    runtime: { phase: 'idle', message: null, lastCheckedAt: 1000, progress: null, issues: [], ...runtime },
  };
}

describe('overallStatus', () => {
  it('is synced as of the oldest of the last checks', () => {
    expect(overallStatus([folder({ lastCheckedAt: 5000 }), folder({ lastCheckedAt: 3000 })])).toEqual({
      kind: 'done',
      issues: 0,
      message: 'All files are synced.',
      lastCheckedAt: 3000,
    });
  });

  it('awaits folders that were never checked', () => {
    const status = overallStatus([folder({}), folder({ lastCheckedAt: null })]);
    expect(status).toMatchObject({ kind: 'loading', lastCheckedAt: null });
  });

  it('names the folder being synced, or counts them', () => {
    const docs = folder({ phase: 'syncing' }, { localPath: '/home/me/Documents' });
    expect(overallStatus([docs, folder({})]).message).toBe("Syncing 'Documents'…");
    expect(overallStatus([docs, folder({ phase: 'syncing' })]).message).toBe('Syncing 2 folders…');
    expect(overallStatus([docs, folder({ phase: 'checking' })]).message).toBe("Syncing 'Documents'…");
  });

  it('is paused when every folder is, and leaves paused folders out otherwise', () => {
    expect(overallStatus([folder({ phase: 'paused' })])).toMatchObject({ kind: 'paused', lastCheckedAt: null });
    expect(overallStatus([folder({ phase: 'paused', lastCheckedAt: 1 }), folder({ lastCheckedAt: 9 })])).toMatchObject({
      kind: 'done',
      lastCheckedAt: 9,
    });
    // Resuming checks the folder right away: until that's done, it's not paused, synced or syncing.
    expect(overallStatus([folder({ phase: 'checking', lastCheckedAt: 1 })]).kind).toBe('loading');
  });

  it('is offline when any folder can’t reach its server', () => {
    const offline = folder({ phase: 'offline' }, { remote: 'cloud' });
    expect(overallStatus([offline, folder({})]).message).toBe("Unable to connect to 'cloud'.");
  });

  it('warns about a Google Drive account that needs its setup, with folders or without', () => {
    const drive = { name: 'Google Drive', needsGoogleProject: true };
    const nas = { name: 'nas', needsGoogleProject: false };
    const warning = { kind: 'warning', issues: 1, message: "'Google Drive' needs a one-time setup." };
    expect(overallStatus([], [drive, nas])).toMatchObject(warning);
    expect(overallStatus([folder({ phase: 'error' }), folder({})], [drive, nas])).toMatchObject(warning);
    expect(overallStatus([], [drive, { ...drive, name: 'Work' }]).message).toBe(
      '2 Google Drive accounts need a one-time setup.',
    );
    expect(overallStatus([folder({ phase: 'syncing' })], [drive]).kind).toBe('syncing');
    expect(overallStatus([], [nas]).kind).toBe('done');
  });

  it('puts what needs the user before being offline', () => {
    const status = overallStatus([folder({ phase: 'offline' }), folder({ phase: 'error', message: 'Gone' })]);
    expect(status).toMatchObject({ kind: 'warning', issues: 1, message: '1 item needs your attention.' });
  });
});
