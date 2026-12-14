import type { ProviderId } from './providers.ts';
import type { Listing } from './sync/types.ts';

/** Minimal access to the local file system that the engine needs beyond rclone. */
export interface LocalFs {
  /** The user's home directory (used for `~` display and path expansion). */
  readonly homeDir: string;
  stat(path: string): Promise<{ isDir: boolean } | null>;
  /**
   * List all files and subdirectories recursively relative to `root` (POSIX `/` paths,
   * symlinks skipped). When provided, the sync engine uses this instead of asking
   * rclone to serialize the local tree over HTTP JSON.
   */
  listDir?(root: string, signal?: AbortSignal): Promise<Listing>;
  /** List only direct children of `relDir` ("" = root) relative to `root` (POSIX `/` paths, symlinks skipped). */
  listDirShallow?(root: string, relDir: string, signal?: AbortSignal): Promise<Listing>;
  /** Fast probe returning true once at least `limit` entries are found under `root`. */
  hasMoreEntries?(root: string, limit: number, signal?: AbortSignal): Promise<boolean>;
  /** Count total non-symlink files and bytes under `root` without retaining file paths in memory. */
  countLocalStats?(root: string, signal?: AbortSignal): Promise<{ files: number; bytes: number }>;
  /** Read a small text file. Returns null when the file doesn't exist. */
  readTextFile(path: string): Promise<string | null>;
  writeTextFile(path: string, content: string): Promise<void>;
  /**
   * Move a file or folder to the trash. When provided, local deletions caused
   * by remote deletions go to the trash instead of being permanent.
   */
  trash?(path: string): Promise<void>;
  /**
   * Watch a folder recursively. `onChange` receives the changed path relative
   * to `path` when known. Returns a function that stops watching.
   */
  watch?(path: string, onChange: (relPath?: string) => void): () => void;
}

/** Everything platform specific that Alto's core needs. */
export interface Platform {
  localFs: LocalFs;
  /** Name of this machine, used in conflict copy file names. */
  hostName: string;
  /** Open an authorization URL in the user's browser. */
  openAuthUrl(url: string, provider: ProviderId): Promise<void> | void;
  /** Optional logger. */
  log?: (level: 'debug' | 'info' | 'warn' | 'error', message: string, ...data: unknown[]) => void;
}
