/** Tables in Alto's database, as Kysely sees them. SQLite booleans are 0 or 1. */
export interface Database {
  remotes: RemotesTable;
  folders: FoldersTable;
  baseline: BaselineTable;
  sync_checkpoints: SyncCheckpointsTable;
  folder_stats_cache: FolderStatsCacheTable;
}

export interface RemotesTable {
  name: string;
  provider: string | null;
  added_at: number;
}

export interface FoldersTable {
  id: string;
  remote: string;
  local_path: string;
  remote_path: string;
  added_at: number;
  paused: number;
}

export interface BaselineTable {
  folder_id: string;
  path: string;
  is_dir: number;
  local_size: number;
  local_mtime: number;
  remote_size: number;
  remote_mtime: number;
  remote_id: string | null;
}

export interface SyncCheckpointsTable {
  folder_id: string;
  dir_path: string;
  status: string;
  updated_at: number;
}

export interface FolderStatsCacheTable {
  folder_id: string;
  local_files: number;
  local_bytes: number;
  updated_at: number;
}
