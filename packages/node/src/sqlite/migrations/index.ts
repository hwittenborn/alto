import type { Migration, MigrationProvider } from 'kysely/migration';
import * as initial from './0001-initial.ts';
import * as incrementalSync from './0002-incremental-sync.ts';
import * as folderStatsCache from './0003-folder-stats-cache.ts';

/**
 * Every migration, in order. They're imported rather than read from a folder
 * at runtime so Vite bundles them into Electron's main process.
 */
const migrations: Record<string, Migration> = {
  '0001-initial': initial,
  '0002-incremental-sync': incrementalSync,
  '0003-folder-stats-cache': folderStatsCache,
};

export const migrationProvider: MigrationProvider = {
  getMigrations: async () => migrations,
};
