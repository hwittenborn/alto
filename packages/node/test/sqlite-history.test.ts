import { mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { Alto, type HistoryEvent, MemoryStorage, type RcloneClient } from '@alto/core';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { SqliteHistory } from '../src/sqlite-storage.ts';

const DAY = 24 * 60 * 60 * 1000;
const event = (name: string, extra: Partial<HistoryEvent> = {}): HistoryEvent => ({
  time: Date.now(),
  folderId: 'docs',
  folder: '/home/me/Documents',
  kind: 'upload',
  path: name,
  ...extra,
});

describe('SqliteHistory', () => {
  let history: SqliteHistory;
  beforeEach(() => {
    history = new SqliteHistory(':memory:');
  });
  afterEach(() => history.close());
  const paths = async (query: Partial<Parameters<SqliteHistory['page']>[0]> = {}) =>
    (await history.page({ limit: 100, ...query })).map((e) => e.path);

  it('gives pages, newest first', async () => {
    await history.append(Array.from({ length: 1234 }, (_, i) => event(`${i}`, { size: i })));
    const first = await history.page({ limit: 2 });
    expect(first).toMatchObject([
      { path: '1233', size: 1233, kind: 'upload', folder: '/home/me/Documents' },
      { path: '1232' },
    ]);
    expect(await paths({ limit: 2, before: first[1]!.id })).toEqual(['1231', '1230']);
    expect(await paths({ limit: 5, before: 3 })).toEqual(['1', '0']);
  });

  it('filters by kind and folder', async () => {
    await history.append([
      event('up'),
      event('gone here', { kind: 'delete-local' }),
      event('gone there', { kind: 'delete-remote', folderId: 'pics' }),
      event('conflict', { kind: 'conflict' }),
      event('resolved', { kind: 'resolve' }),
      event('error', { kind: 'error' }),
    ]);
    expect(await paths({ filter: 'deletions' })).toEqual(['gone there', 'gone here']);
    expect(await paths({ filter: 'deletions', folderId: 'docs' })).toEqual(['gone here']);
    expect(await paths({ filter: 'conflicts' })).toEqual(['resolved', 'conflict']);
    expect(await paths({ filter: 'errors' })).toEqual(['error']);
  });

  it('searches for exactly what’s typed', async () => {
    await history.append([event('Taxes/100%.pdf'), event('Taxes/1000.pdf'), event('a_b.txt'), event('aXb.txt')]);
    await history.append([event('back\\slash')]);
    expect(await paths({ search: '100%' })).toEqual(['Taxes/100%.pdf']);
    expect(await paths({ search: 'A_B' })).toEqual(['a_b.txt']);
    expect(await paths({ search: 'k\\s' })).toEqual(['back\\slash']);
    expect(await paths({ search: 'taxes' })).toHaveLength(2);
  });

  it('drops what’s older than 30 days, and the oldest of too many', async () => {
    await history.append([
      event('old', { time: Date.now() - 31 * DAY }),
      event('recent', { time: Date.now() - 29 * DAY }),
    ]);
    expect(await paths()).toEqual(['recent']);
    await history.append(Array.from({ length: 50_001 }, (_, i) => event(`${i}`)));
    expect(await paths({ limit: 100_000 })).toHaveLength(50_000);
    expect(await paths({ search: 'recent' })).toEqual([]);
  });

  it('knows which problems are still open', async () => {
    await history.append([
      event('settled', { kind: 'conflict' }),
      event('settled', { kind: 'resolve' }),
      event('open', { kind: 'conflict' }),
      event('failing', { kind: 'error' }),
      event('elsewhere', { kind: 'error', folderId: 'pics' }),
      event('', { kind: 'error' }),
    ]);
    const open = await history.openProblems('docs');
    expect(open.map((p) => `${p.kind} ${p.path}`).sort()).toEqual(['conflict open', 'error failing']);
  });
});

it('Alto starts with a history it can’t read', async () => {
  const file = path.join(mkdtempSync(path.join(tmpdir(), 'alto-')), 'history.db');
  writeFileSync(file, 'not a database'.repeat(100));
  const alto = new Alto({
    rclone: { version: async () => ({ version: 'v1' }), dumpConfig: async () => ({}) } as unknown as RcloneClient,
    storage: new MemoryStorage(),
    history: new SqliteHistory(file),
    platform: { localFs: { homeDir: '/home/me' } as never, hostName: 'laptop', openAuthUrl: () => {} },
  });
  await alto.start();
  expect(alto.store.getState().ready).toBe(true);
  await expect(alto.getHistory({ limit: 1 })).rejects.toThrow(/not a database/);
  await alto.stop();
});
