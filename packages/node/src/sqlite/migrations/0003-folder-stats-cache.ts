import { type Kysely } from 'kysely';

export async function up(db: Kysely<unknown>): Promise<void> {
  await db.schema
    .createTable('folder_stats_cache')
    .addColumn('folder_id', 'text', (col) => col.primaryKey().notNull().references('folders.id').onDelete('cascade'))
    .addColumn('local_files', 'integer', (col) => col.notNull())
    .addColumn('local_bytes', 'integer', (col) => col.notNull())
    .addColumn('updated_at', 'integer', (col) => col.notNull())
    .execute();
}

export async function down(db: Kysely<unknown>): Promise<void> {
  await db.schema.dropTable('folder_stats_cache').execute();
}
