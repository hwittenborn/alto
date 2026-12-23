import { type Kysely, sql } from 'kysely';

export async function up(db: Kysely<unknown>): Promise<void> {
  await db.schema.alterTable('baseline').addColumn('remote_id', 'text').execute();

  await db.schema
    .createTable('sync_checkpoints')
    .addColumn('folder_id', 'text', (col) => col.notNull().references('folders.id').onDelete('cascade'))
    .addColumn('dir_path', 'text', (col) => col.notNull())
    .addColumn('status', 'text', (col) => col.notNull())
    .addColumn('updated_at', 'integer', (col) => col.notNull())
    .addPrimaryKeyConstraint('sync_checkpoints_pk', ['folder_id', 'dir_path'])
    .modifyEnd(sql`without rowid`)
    .execute();
}

export async function down(db: Kysely<unknown>): Promise<void> {
  await db.schema.dropTable('sync_checkpoints').execute();
}
