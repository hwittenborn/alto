import { type Generated, Kysely, SqliteDialect, sql } from 'kysely';
import {
  HISTORY_FILTERS,
  type HistoryEntry,
  type HistoryEvent,
  type HistoryKind,
  type HistoryQuery,
  type HistoryStorage,
} from '@alto/core';
import type { SqliteStorageOptions } from './storage.ts';

interface HistoryDatabase {
  history: {
    id: Generated<number>;
    time: number;
    folder_id: string;
    folder: string;
    kind: HistoryKind;
    path: string;
    size: number | null;
    items: number | null;
    detail: string | null;
  };
}

const KEEP_FOR = 30 * 24 * 60 * 60 * 1000;
/** About 7 MB. */
const KEEP_AT_MOST = 50_000;
/** Rows per statement, well under SQLite's bound parameter limit. */
const CHUNK = 500;

/**
 * History in a SQLite database of its own: it's written far more than Alto's
 * other data, and Alto still works if something's wrong with it. There are no
 * indexes, as looking through all of it only takes milliseconds.
 */
export class SqliteHistory implements HistoryStorage {
  private readonly kysely: Kysely<HistoryDatabase>;
  private opened: Promise<Kysely<HistoryDatabase>> | null = null;

  constructor(options: SqliteStorageOptions) {
    this.kysely = new Kysely({ dialect: new SqliteDialect({ database: () => options.open() }) });
  }

  async close(): Promise<void> {
    await this.kysely.destroy();
  }

  private db(): Promise<Kysely<HistoryDatabase>> {
    this.opened ??= this.open();
    return this.opened;
  }

  private async open(): Promise<Kysely<HistoryDatabase>> {
    await sql`PRAGMA journal_mode = WAL`.execute(this.kysely);
    await sql`PRAGMA synchronous = NORMAL`.execute(this.kysely);
    await this.kysely.schema
      .createTable('history')
      .ifNotExists()
      .addColumn('id', 'integer', (col) => col.primaryKey())
      .addColumn('time', 'integer', (col) => col.notNull())
      .addColumn('folder_id', 'text', (col) => col.notNull())
      .addColumn('folder', 'text', (col) => col.notNull())
      .addColumn('kind', 'text', (col) => col.notNull())
      .addColumn('path', 'text', (col) => col.notNull())
      .addColumn('size', 'integer')
      .addColumn('items', 'integer')
      .addColumn('detail', 'text')
      .execute();
    return this.kysely;
  }

  async append(events: HistoryEvent[]): Promise<void> {
    const db = await this.db();
    const rows = events.map((e) => ({
      time: e.time,
      folder_id: e.folderId,
      folder: e.folder,
      kind: e.kind,
      path: e.path,
      size: e.size ?? null,
      items: e.items ?? null,
      detail: e.detail ?? null,
    }));
    await db.transaction().execute(async (trx) => {
      for (let i = 0; i < rows.length; i += CHUNK) {
        await trx
          .insertInto('history')
          .values(rows.slice(i, i + CHUNK))
          .execute();
      }
      // Entries are in order, so only the ones that go are looked at.
      await sql`DELETE FROM history WHERE id <= (SELECT max(id) FROM history) - ${KEEP_AT_MOST}
        OR id < (SELECT id FROM history WHERE time >= ${Date.now() - KEEP_FOR} ORDER BY id LIMIT 1)`.execute(trx);
    });
  }

  async page({ folderId, filter, search, before, limit }: HistoryQuery): Promise<HistoryEntry[]> {
    const db = await this.db();
    let query = db.selectFrom('history').selectAll().orderBy('id', 'desc').limit(limit);
    if (folderId !== undefined) query = query.where('folder_id', '=', folderId);
    if (filter) query = query.where('kind', 'in', HISTORY_FILTERS[filter]);
    if (search) {
      const pattern = `%${search.replace(/[\\%_]/g, '\\$&')}%`;
      query = query.where(sql<boolean>`path LIKE ${pattern} ESCAPE '\\'`);
    }
    if (before !== undefined) query = query.where('id', '<', before);
    return (await query.execute()).map((r) => ({
      id: r.id,
      time: r.time,
      folderId: r.folder_id,
      folder: r.folder,
      kind: r.kind,
      path: r.path,
      size: r.size ?? undefined,
      items: r.items ?? undefined,
      detail: r.detail ?? undefined,
    }));
  }

  async openProblems(folderId: string): Promise<Array<{ kind: HistoryKind; path: string }>> {
    const db = await this.db();
    // With max(), SQLite takes the other columns from the row that has it. Problems
    // with the folder itself have no path: nothing says when those are over.
    const { rows } = await sql<{ kind: HistoryKind; path: string }>`
      SELECT kind, path, max(id) FROM history WHERE folder_id = ${folderId} AND path != ''
      GROUP BY path HAVING kind IN ('conflict', 'error')`.execute(db);
    return rows.map(({ kind, path }) => ({ kind, path }));
  }
}
