import { mkdir } from 'node:fs/promises';
import { dirname } from 'node:path';
import { SqliteHistory as History, SqliteStorage as Storage, type SqliteStorageOptions } from '@alto/sqlite';
import { nodeSqliteDatabase } from './sqlite/node-sqlite.ts';

/** A database in a file, through Node's built-in `node:sqlite`. */
const inFile = (path: string): SqliteStorageOptions => ({
  name: path,
  open: async () => {
    if (path !== ':memory:') await mkdir(dirname(path), { recursive: true });
    return nodeSqliteDatabase(path);
  },
});

/** Alto's SQLite storage in a file. */
export class SqliteStorage extends Storage {
  constructor(path: string) {
    super(inFile(path));
  }
}

/** Alto's history in a file. */
export class SqliteHistory extends History {
  constructor(path: string) {
    super(inFile(path));
  }
}
