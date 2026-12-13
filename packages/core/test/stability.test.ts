import { describe, expect, it } from 'vitest';
import { Alto } from '../src/alto.ts';
import type { LocalFs } from '../src/platform.ts';
import type { RcloneClient } from '../src/rclone/client.ts';
import { MemoryStorage } from '../src/storage.ts';
import { SyncEngine } from '../src/sync/engine.ts';

function fakeLocalFs(overrides: Partial<LocalFs> = {}): LocalFs {
  return {
    homeDir: '/home/me',
    protectedPaths: ['/home/me/.config/alto', '/home/me/.cache/alto'],
    stat: async () => ({ isDir: true }),
    readTextFile: async () => null,
    writeTextFile: async () => {},
    ...overrides,
  };
}

function fakeRclone(remotes: Record<string, Record<string, string>> = { nas: { type: 'webdav' } }): RcloneClient {
  return {
    version: async () => ({ version: 'v1.70.0' }),
    dumpConfig: async () => remotes,
    list: async () => [],
    stat: async () => ({ IsDir: true, Name: 'dir', Path: 'dir', Size: -1, ModTime: '2026-01-01T00:00:00Z' }),
    mkdir: async () => {},
    fsInfo: async () => ({ Precision: 1_000_000_000, Hashes: [], Features: {} }),
  } as unknown as RcloneClient;
}

describe('multi-folder stability guards', () => {
  it('rejects syncing the entire home directory or Alto config/cache paths', async () => {
    const alto = new Alto({
      rclone: fakeRclone(),
      storage: new MemoryStorage(),
      platform: { localFs: fakeLocalFs(), hostName: 'host', openAuthUrl: () => {} },
      autoSync: false,
    });
    await alto.start();

    const homeRes = await alto.addFolder({ remote: 'nas', localPath: '/home/me', remotePath: '/Home' });
    expect(homeRes.ok).toBe(false);
    if (!homeRes.ok) expect(homeRes.error.code).toBe('local-home');

    const configRes = await alto.addFolder({
      remote: 'nas',
      localPath: '/home/me/.config/alto',
      remotePath: '/AltoCfg',
    });
    expect(configRes.ok).toBe(false);
    if (!configRes.ok) expect(configRes.error.code).toBe('local-protected');

    const okRes = await alto.addFolder({
      remote: 'nas',
      localPath: '/home/me/Documents',
      remotePath: '/Documents',
    });
    expect(okRes.ok).toBe(true);
    await alto.stop();
  });

  it('pauses and resumes all folders with setAllPaused', async () => {
    const alto = new Alto({
      rclone: fakeRclone(),
      storage: new MemoryStorage(),
      platform: { localFs: fakeLocalFs(), hostName: 'host', openAuthUrl: () => {} },
      autoSync: false,
    });
    await alto.start();

    await alto.addFolder({ remote: 'nas', localPath: '/home/me/Docs', remotePath: '/Docs' });
    await alto.addFolder({ remote: 'nas', localPath: '/home/me/Pics', remotePath: '/Pics' });

    await alto.setAllPaused(true);
    expect(alto.store.getState().folders.every((f) => f.paused)).toBe(true);
    expect(alto.store.getState().overall.kind).toBe('paused');

    await alto.setAllPaused(false);
    expect(alto.store.getState().folders.every((f) => !f.paused)).toBe(true);
    await alto.stop();
  });

  it('bounds watcher burst paths and clamps folder concurrency', async () => {
    let emitChange: ((relPath?: string) => void) | undefined;
    const engine = new SyncEngine({
      rclone: fakeRclone(),
      storage: new MemoryStorage(),
      platform: {
        localFs: fakeLocalFs({
          watch: (_path, onChange) => {
            emitChange = onChange;
            return () => {};
          },
        }),
        hostName: 'host',
        openAuthUrl: () => {},
      },
      debounce: 50,
      folderConcurrency: 2,
    });

    engine.add({ id: 'f1', remote: 'nas', localPath: '/home/me/Docs', remotePath: 'Docs', addedAt: 1 });
    expect(emitChange).toBeDefined();

    for (let i = 0; i < 250; i++) emitChange!(`file-${i}.txt`);

    const internal = (engine as unknown as { folders: Map<string, { full: boolean; changed: Set<string> }> }).folders.get(
      'f1',
    );
    expect(internal?.full).toBe(true);
    expect(internal?.changed.size).toBe(0);

    engine.setFolderConcurrency(99);
    expect((engine as unknown as { queue: { concurrency: number } }).queue.concurrency).toBe(4);
    engine.setFolderConcurrency(0);
    expect((engine as unknown as { queue: { concurrency: number } }).queue.concurrency).toBe(1);

    engine.setTransferConcurrency(99);
    expect((engine as unknown as { opts: { transferConcurrency: number } }).opts.transferConcurrency).toBe(12);
    engine.setTransferConcurrency(0);
    expect((engine as unknown as { opts: { transferConcurrency: number } }).opts.transferConcurrency).toBe(1);

    await engine.stop();
  });
});
