import { type SqliteDatabase, SqliteStorage } from '@alto/sqlite';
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

export const openStorage = () =>
  new SqliteStorage({ name: 'alto.db', open: async () => expoSqliteDatabase('alto.db') });
