import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { afterAll, beforeAll, expect, it } from 'vitest';
import { folderTitle, remoteFs } from '../src/index.ts';
import { type ServerEnv, serverRead, serverWrite, startServers, TestClient } from './harness.ts';

let env: ServerEnv;
beforeAll(async () => {
  env = await startServers();
}, 30_000);
afterAll(() => env.stop());

const marketing = { id: 'M-1_a', name: 'Marketing' };

/** Has the WebDAV server stand in for Google Drive, with a shared drive in its `shared` folder. */
function pretendDrive(client: TestClient, drives: () => unknown): void {
  const rclone = client.daemon.client;
  const call = rclone.call.bind(rclone);
  const inDrive = (value: unknown) =>
    typeof value === 'string' ? value.replace('server,team_drive="M-1_a",root_folder_id=:', 'server:shared/') : value;
  rclone.call = async (method: string, params: Record<string, unknown> = {}, options = {}) => {
    if (method === 'backend/command') return { result: drives() } as never;
    const mapped = Object.fromEntries(Object.entries(params).map(([k, v]) => [k, inDrive(v)]));
    const result = await call(method, mapped, options);
    return (method === 'config/dump' ? { server: { type: 'drive', client_id: 'own' } } : result) as never;
  };
}

it('addresses a shared drive with a connection string', () => {
  expect(remoteFs({ remote: 'Work' }, 'a/b')).toBe('Work:a/b');
  expect(remoteFs({ remote: 'Work', drive: marketing }, 'a')).toBe('Work,team_drive="M-1_a",root_folder_id=:a');
  expect(remoteFs({ remote: 'Work', drive: { id: 'a":b', name: '' } })).toBe(
    'Work,team_drive="a"":b",root_folder_id=:',
  );
});

it('syncs a folder in a shared drive, apart from the same path in the account’s own', async () => {
  const client = await TestClient.create(env, 'drives');
  const { alto } = client;
  try {
    let drives = () => [{ kind: 'drive#drive', ...marketing }];
    pretendDrive(client, () => drives());
    serverWrite(env, 'Plans/own.txt', 'own');
    serverWrite(env, 'shared/Plans/team.txt', 'team');
    await client.connect(env, 'webdav', 'Plans');

    expect(await alto.listDrives('server')).toEqual([marketing]);
    expect(await alto.listFolders('server', '', marketing)).toEqual(['Plans']);

    const localPath = join(client.dir, '../team');
    mkdirSync(localPath);
    const added = await alto.addFolder({ remote: 'server', localPath, remotePath: 'Plans', drive: marketing });
    if (!added.ok) throw new Error(added.error.message);
    const inside = join(client.dir, '../inside');
    mkdirSync(inside);
    expect(
      await alto.addFolder({ remote: 'server', localPath: inside, remotePath: 'Plans/x', drive: marketing }),
    ).toMatchObject({ error: { code: 'remote-overlap' } });

    writeFileSync(join(localPath, '.altoignore'), '*.tmp\n');
    await client.sync();
    await alto.engine.get(added.value.id)!.sync();
    expect(client.tree()).toEqual(['own.txt']);
    expect(serverRead(env, 'shared/Plans/.altoignore')).toBe('*.tmp\n');
    expect(serverRead(env, 'Plans/.altoignore')).toBeNull();
    const titles = alto.store.getState().folders.map((f) => folderTitle(f, '').remote);
    expect(titles).toEqual(['/Plans', 'Marketing/Plans']);

    drives = () => {
      throw new Error('offline');
    };
    expect(await alto.listDrives('server')).toEqual([]);
  } finally {
    await client.close();
  }
}, 30_000);
