import type { Kysely } from 'kysely';

// The shared drive a folder is in, when it isn't in the account's own.
export async function up(db: Kysely<unknown>): Promise<void> {
  await db.schema.alterTable('folders').addColumn('drive_id', 'text').execute();
  await db.schema.alterTable('folders').addColumn('drive_name', 'text').execute();
}

export async function down(db: Kysely<unknown>): Promise<void> {
  await db.schema.alterTable('folders').dropColumn('drive_name').execute();
  await db.schema.alterTable('folders').dropColumn('drive_id').execute();
}
