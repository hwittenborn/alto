import { mkdir } from 'node:fs/promises';
import { dirname } from 'node:path';
import { SqliteStorage as Storage } from '@alto/sqlite';
import { nodeSqliteDatabase } from './sqlite/node-sqlite.ts';

/** Alto's SQLite storage in a file, through Node's built-in `node:sqlite`. */
export class SqliteStorage extends Storage {
  constructor(path: string) {
    super({
      name: path,
      open: async () => {
        if (path !== ':memory:') await mkdir(dirname(path), { recursive: true });
        return nodeSqliteDatabase(path);
      },
    });
  }
}
