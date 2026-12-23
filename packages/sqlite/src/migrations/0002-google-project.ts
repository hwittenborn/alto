import type { Kysely } from 'kysely';

// The Google Cloud project that a Google Drive remote's requests are counted against.
export async function up(db: Kysely<unknown>): Promise<void> {
  await db.schema.alterTable('remotes').addColumn('google_project', 'text').execute();
}

export async function down(db: Kysely<unknown>): Promise<void> {
  await db.schema.alterTable('remotes').dropColumn('google_project').execute();
}
