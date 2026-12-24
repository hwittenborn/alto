import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { overallStatus } from '../src/describe.ts';
import type { FolderPhase } from '../src/index.ts';
import { type ServerEnv, serverRead, sleep, startServers, TestClient } from './harness.ts';

let env: ServerEnv;
let counter = 0;

beforeAll(async () => {
  env = await startServers();
});

afterAll(async () => {
  await env?.stop();
});

/** Every phase and overall status the folder shows during `run`, in order. */
async function shownDuring(client: TestClient, run: () => Promise<void>): Promise<string[]> {
  const { folder } = client;
  const shown: string[] = [];
  const note = (phase: FolderPhase) => {
    const { kind } = overallStatus([{ ...folder.record, runtime: folder.runtime }]);
    const entry = `${phase}/${kind}`;
    if (shown.at(-1) !== entry) shown.push(entry);
  };
  let runtime = folder.runtime;
  Object.defineProperty(folder, 'runtime', {
    configurable: true,
    get: () => runtime,
    set: (next: typeof runtime) => {
      runtime = next;
      note(next.phase);
    },
  });
  try {
    await run();
  } finally {
    Object.defineProperty(folder, 'runtime', { configurable: true, writable: true, value: runtime });
  }
  return shown;
}

/** Listings take as long as they do in a big folder on a far away server. */
function slowListings(client: TestClient): void {
  const rclone = client.daemon.client;
  const list = rclone.list.bind(rclone);
  rclone.list = async (...args) => {
    await sleep(1_300);
    return list(...args);
  };
}

/** Another app changes a file: through the server, which caches what's in its folders. */
async function put(path: string, content: string): Promise<void> {
  const { url, username, password } = env.backends.webdav.values as Record<string, string>;
  const response = await fetch(new URL(path, url), {
    method: 'PUT',
    headers: { authorization: `Basic ${Buffer.from(`${username}:${password}`).toString('base64')}` },
    body: content,
  });
  expect(response.ok).toBe(true);
}

describe('checking for changes', () => {
  it('shows nothing until there is something to sync, however long it takes', async () => {
    const client = await TestClient.create(env, `check${++counter}`);
    const remotePath = `check-${counter}`;
    try {
      await client.connect(env, 'webdav', remotePath);
      client.write('a.txt', 'a');
      await client.sync();

      slowListings(client);
      expect(await shownDuring(client, () => client.sync())).toEqual(['idle/done']);

      await put(`${remotePath}/b.txt`, 'b');
      expect(await shownDuring(client, () => client.sync())).toEqual(['syncing/syncing', 'idle/done']);
      expect(client.read('b.txt')).toBe('b');
    } finally {
      await client.close();
    }
  });

  it('shows nothing while an unresolved conflict is compared again', async () => {
    const client = await TestClient.create(env, `check${++counter}`);
    const remotePath = `check-${counter}`;
    try {
      await client.connect(env, 'webdav', remotePath);
      client.write('a.txt', 'v1');
      await client.sync();

      // WebDAV's times are in whole seconds: later than the upload.
      await sleep(1_100);
      // The same size on both sides, so only their contents tell them apart.
      client.write('a.txt', 'v2');
      await put(`${remotePath}/a.txt`, 'v3');
      for (let cycle = 0; cycle < 2; cycle++) {
        expect(await shownDuring(client, () => client.sync())).toEqual(['idle/warning']);
        expect(client.issues).toMatchObject([{ kind: 'conflict', path: 'a.txt', reason: 'both-modified' }]);
      }
      expect(client.read('a.txt')).toBe('v2');
      expect(serverRead(env, `${remotePath}/a.txt`)).toBe('v3');
    } finally {
      await client.close();
    }
  });
});
