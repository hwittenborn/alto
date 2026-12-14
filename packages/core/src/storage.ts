import type { ProviderId } from './providers.ts';
import type { Baseline, BaselineEntry } from './sync/types.ts';

export interface RemoteRecord {
  /** rclone remote name (also the display name). */
  name: string;
  provider: ProviderId | null;
  addedAt: number;
}

export interface FolderRecord {
  id: string;
  remote: string;
  /** Absolute local path, no trailing slash. */
  localPath: string;
  /** Path on the remote, no leading or trailing slash ("" = root). */
  remotePath: string;
  addedAt: number;
  paused?: boolean;
}

export interface AltoConfig {
  remotes: RemoteRecord[];
  folders: FolderRecord[];
}

export function emptyConfig(): AltoConfig {
  return { remotes: [], folders: [] };
}

export interface BaselineChanges {
  upserts: Map<string, BaselineEntry>;
  deletes: Set<string>;
}

export type SyncCheckpointStatus = 'pending' | 'done';

export interface SyncCheckpoint {
  dirPath: string;
  status: SyncCheckpointStatus;
  updatedAt: number;
}

export interface FolderStatsCache {
  localFiles: number;
  localBytes: number;
  updatedAt: number;
}

/**
 * Persistence used by Alto. Implementations exist for SQLite (Electron, via
 * Kysely over `node:sqlite`) and memory (tests). A React Native app could
 * back it with MMKV, SQLite or AsyncStorage.
 */
export interface AltoStorage {
  loadConfig(): Promise<AltoConfig>;
  saveConfig(config: AltoConfig): Promise<void>;
  loadBaseline(folderId: string): Promise<Baseline>;
  /** Load only direct children of `dirPath` ("" = root) for incremental sync. */
  loadBaselineDir?(folderId: string, dirPath: string): Promise<Baseline>;
  /** Count synced files and bytes in the baseline without loading rows into RAM. */
  countBaselineFiles?(folderId: string): Promise<{ files: number; bytes: number }>;
  /** Apply incremental changes to a folder's baseline. */
  updateBaseline(folderId: string, changes: BaselineChanges): Promise<void>;
  deleteBaseline(folderId: string): Promise<void>;
  loadCheckpoints?(folderId: string): Promise<SyncCheckpoint[]>;
  saveCheckpoints?(folderId: string, checkpoints: readonly SyncCheckpoint[]): Promise<void>;
  clearCheckpoints?(folderId: string): Promise<void>;
  loadFolderStats?(folderId: string): Promise<FolderStatsCache | null>;
  saveFolderStats?(folderId: string, stats: FolderStatsCache): Promise<void>;
}

/** Storage that keeps everything in memory. Useful for tests and previews. */
export class MemoryStorage implements AltoStorage {
  private config: AltoConfig = emptyConfig();
  private readonly baselines = new Map<string, Baseline>();
  private readonly checkpoints = new Map<string, Map<string, SyncCheckpoint>>();
  private readonly folderStats = new Map<string, FolderStatsCache>();

  async loadConfig(): Promise<AltoConfig> {
    return structuredClone(this.config);
  }

  async saveConfig(config: AltoConfig): Promise<void> {
    this.config = structuredClone(config);
  }

  async loadBaseline(folderId: string): Promise<Baseline> {
    return new Map(this.baselines.get(folderId) ?? []);
  }

  async loadBaselineDir(folderId: string, dirPath: string): Promise<Baseline> {
    const baseline = this.baselines.get(folderId);
    const out: Baseline = new Map();
    if (!baseline) return out;
    const prefix = dirPath ? `${dirPath}/` : '';
    for (const [path, entry] of baseline) {
      if (dirPath === '') {
        if (!path.includes('/')) out.set(path, entry);
      } else if (path.startsWith(prefix)) {
        const rest = path.slice(prefix.length);
        if (rest.length > 0 && !rest.includes('/')) out.set(path, entry);
      }
    }
    return out;
  }

  async countBaselineFiles(folderId: string): Promise<{ files: number; bytes: number }> {
    const baseline = this.baselines.get(folderId);
    if (!baseline) return { files: 0, bytes: 0 };
    let files = 0;
    let bytes = 0;
    for (const entry of baseline.values()) {
      if (entry.isDir) continue;
      files++;
      if (entry.local.size > 0) bytes += entry.local.size;
    }
    return { files, bytes };
  }

  async updateBaseline(folderId: string, changes: BaselineChanges): Promise<void> {
    const baseline = this.baselines.get(folderId) ?? new Map();
    for (const path of changes.deletes) baseline.delete(path);
    for (const [path, entry] of changes.upserts) baseline.set(path, entry);
    this.baselines.set(folderId, baseline);
  }

  async deleteBaseline(folderId: string): Promise<void> {
    this.baselines.delete(folderId);
    this.checkpoints.delete(folderId);
    this.folderStats.delete(folderId);
  }

  async loadCheckpoints(folderId: string): Promise<SyncCheckpoint[]> {
    return [...(this.checkpoints.get(folderId)?.values() ?? [])];
  }

  async saveCheckpoints(folderId: string, checkpoints: readonly SyncCheckpoint[]): Promise<void> {
    let map = this.checkpoints.get(folderId);
    if (!map) {
      map = new Map();
      this.checkpoints.set(folderId, map);
    }
    for (const cp of checkpoints) map.set(cp.dirPath, cp);
  }

  async clearCheckpoints(folderId: string): Promise<void> {
    this.checkpoints.delete(folderId);
  }

  async loadFolderStats(folderId: string): Promise<FolderStatsCache | null> {
    return this.folderStats.get(folderId) ?? null;
  }

  async saveFolderStats(folderId: string, stats: FolderStatsCache): Promise<void> {
    this.folderStats.set(folderId, { ...stats });
  }
}
