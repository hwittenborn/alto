import { type SqliteDatabase, SqliteHistory, SqliteStorage, type SqliteStorageOptions } from '@alto/sqlite';
import { openDatabaseSync, type SQLiteBindParams, type SQLiteStatement } from 'expo-sqlite';

/** Presents expo-sqlite as the better-sqlite3 interface Kysely expects. */
function expoSqliteDatabase(name: string): SqliteDatabase {
  const db = openDatabaseSync(name);
  // Kysely prepares a statement for each query and never hands it back, so
  // it's released as soon as it has run.
  const once = <T>(statement: SQLiteStatement, use: () => T): T => {
    try {
      return use();
    } finally {
      statement.finalizeSync();
    }
  };
  return {
    close: () => db.closeSync(),
    prepare: (sql) => {
      const statement = db.prepareSync(sql);
      const execute = (parameters: readonly unknown[]) => statement.executeSync(parameters as SQLiteBindParams);
      return {
        reader: statement.getColumnNamesSync().length > 0,
        all: (parameters) => once(statement, () => execute(parameters).getAllSync()),
        run: (parameters) =>
          once(statement, () => {
            const { changes, lastInsertRowId } = execute(parameters);
            return { changes, lastInsertRowid: lastInsertRowId };
          }),
        iterate: (parameters) => once(statement, () => execute(parameters).getAllSync()).values(),
      };
    },
  };
}

const database = (name: string): SqliteStorageOptions => ({ name, open: async () => expoSqliteDatabase(name) });

export const openStorage = () => new SqliteStorage(database('alto.db'));
export const openHistory = () => new SqliteHistory(database('history.db'));
