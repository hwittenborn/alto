import { afterAll, beforeAll, expect, it } from 'vitest';
import { RcloneError } from '../src/index.ts';
import { type ServerEnv, startServers, TestClient } from './harness.ts';

let env: ServerEnv;

beforeAll(async () => {
  env = await startServers();
});

afterAll(async () => {
  await env?.stop();
});

it('records everything that happens to a file once', async () => {
  const a = await TestClient.create(env, 'a');
  const b = await TestClient.create(env, 'b');
  /** What was added since the last look, oldest first. */
  let seen = 0;
  const news = async () => {
    const entries = await a.alto.getHistory({ limit: 100 });
    const added = entries.filter((e) => e.id > seen).reverse();
    seen = entries[0]?.id ?? 0;
    return added.map(({ kind, path, size, items, detail }) => ({ kind, path, size, items, detail }));
  };
  try {
    await a.connect(env, 'webdav', 'history');
    await b.connect(env, 'webdav', 'history');

    a.write('up.txt', 'hello');
    await a.sync();
    expect(await news()).toEqual([{ kind: 'upload', path: 'up.txt', size: 5 }]);

    await b.sync();
    b.write('down.txt', 'hi');
    b.write('Trip/one.txt', '1');
    b.write('Trip/more/two.txt', '2');
    await b.sync();
    await a.sync();
    const downloads = await news();
    expect(downloads.map((e) => `${e.kind} ${e.path}`).sort()).toEqual([
      'download Trip/more/two.txt',
      'download Trip/one.txt',
      'download down.txt',
    ]);

    a.remove('up.txt');
    await a.sync();
    expect(await news()).toEqual([{ kind: 'delete-remote', path: 'up.txt' }]);
    await b.sync();
    b.remove('Trip');
    await b.sync();
    await a.sync();
    expect(await news()).toEqual([{ kind: 'delete-local', path: 'Trip', items: 3 }]);

    // A conflict stays one however often it's found, also after a restart.
    a.write('down.txt', 'by a');
    b.write('down.txt', 'by b, longer');
    await b.sync();
    await a.sync();
    await a.sync();
    expect(await news()).toEqual([{ kind: 'conflict', path: 'down.txt', detail: 'both-modified' }]);
    const restart = () => ((a.folder as unknown as { reported: null }).reported = null);
    restart();
    await a.sync();
    expect(await news()).toEqual([]);
    await a.alto.resolveConflict(a.folderId, 'down.txt', 'remote');
    await a.sync();
    expect(await news()).toEqual([{ kind: 'resolve', path: 'down.txt', detail: 'remote' }]);

    // So does an error, even when its text changes or it's dismissed.
    const { client } = a.daemon;
    const copyFile = client.copyFile.bind(client);
    let tries = 0;
    let problem = 'permission denied';
    client.copyFile = async () => {
      throw new RcloneError('operations/copyfile', `${problem} (request ${++tries})`, 500);
    };
    a.write('bad.txt', 'x');
    await a.sync();
    await a.sync();
    await a.alto.dismissIssue(a.folderId, a.issues[0]!.id);
    await a.sync();
    restart();
    await a.sync();
    expect(tries).toBe(4);
    expect(await news()).toEqual([{ kind: 'error', path: 'bad.txt', detail: 'permission denied (request 1)' }]);

    // Being offline isn't an error of each file.
    client.copyFile = copyFile;
    await a.sync();
    expect(await news()).toMatchObject([{ kind: 'upload', path: 'bad.txt' }]);
    problem = 'dial tcp: connection refused';
    client.copyFile = async () => {
      throw new RcloneError('operations/copyfile', problem, 500);
    };
    a.write('offline.txt', 'x');
    await a.sync();
    expect(a.issues).toHaveLength(1);
    expect(await news()).toEqual([]);
    client.copyFile = copyFile;

    // The folder itself being gone is one too. Its history outlives it.
    a.remove('');
    await a.folder.sync();
    await a.folder.sync();
    expect(await news()).toMatchObject([{ kind: 'error', path: '' }]);
    await a.alto.removeFolder(a.folderId);
    expect(await a.alto.getHistory({ folderId: a.folderId, limit: 100 })).toHaveLength(11);
  } finally {
    await a.close();
    await b.close();
  }
});
