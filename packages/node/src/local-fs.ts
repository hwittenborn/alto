import { mkdir, readFile, rename, stat, writeFile } from 'node:fs/promises';
import { homedir } from 'node:os';
import { dirname, relative, resolve } from 'node:path';
import type { LocalFs } from '@alto/core';
import { watch as chokidarWatch } from 'chokidar';

export interface NodeLocalFsOptions {
  homeDir?: string;
  /**
   * Moves a file or folder to the trash, e.g. Electron's `shell.trashItem`.
   * Without it, local deletions are permanent.
   */
  trash?: (path: string) => Promise<void>;
  /** Watch folders for changes. Default true. */
  watch?: boolean;
  /** Paths the file watcher must ignore (e.g. Alto's own config/cache directories). */
  ignoredPaths?: readonly string[];
  /** Paths that must never be synced (defaults to `ignoredPaths`). */
  protectedPaths?: readonly string[];
  /** Called when a folder watcher hits an error (e.g. ENOSPC / EMFILE). */
  onWatchError?: (path: string, err: unknown) => void;
}

function normalizePathList(paths?: readonly string[]): string[] {
  if (!paths) return [];
  return [...new Set(paths.filter(Boolean).map((p) => resolve(p).replace(/\/+$/, '') || '/'))];
}

function isIgnoredTarget(candidate: string, ignored: readonly string[]): boolean {
  if (/\.[0-9a-z]{6,}\.partial$/i.test(candidate) || /\.alto-\d+-\d+\.tmp$/i.test(candidate)) return true;
  if (ignored.length === 0) return false;
  const normalized = candidate.replace(/\/+$/, '') || '/';
  return ignored.some((root) => normalized === root || normalized.startsWith(`${root}/`));
}

/** `LocalFs` for Node.js and Electron. */
export class NodeLocalFs implements LocalFs {
  readonly homeDir: string;
  readonly protectedPaths: readonly string[];
  readonly trash?: (path: string) => Promise<void>;
  readonly watch?: (path: string, onChange: (relPath?: string) => void) => () => void;

  constructor(options: NodeLocalFsOptions = {}) {
    this.homeDir = options.homeDir ?? homedir();
    const ignored = normalizePathList(options.ignoredPaths);
    this.protectedPaths = options.protectedPaths ? normalizePathList(options.protectedPaths) : ignored;
    this.trash = options.trash;
    if (options.watch !== false) {
      this.watch = (path, onChange) => {
        const watcher = chokidarWatch(path, {
          ignoreInitial: true,
          followSymlinks: false,
          ignorePermissionErrors: true,
          // rclone writes downloads to `*.partial` files first; ignore them and Alto's own paths.
          ignored: (p: string) => isIgnoredTarget(p, ignored),
          // Every change is reported right away: files still being written
          // are held back by the sync engine (SETTLE_TIME). chokidar's
          // awaitWriteFinish would drop the deletion of a file it hadn't
          // reported yet, which a sync may have uploaded already.
        });
        watcher.on('all', (_event, changed) => onChange(relative(path, changed)));
        watcher.on('error', (err) => {
          options.onWatchError?.(path, err);
          const code = (err as NodeJS.ErrnoException | undefined)?.code;
          if (code === 'ENOSPC' || code === 'EMFILE') {
            void watcher.close();
          }
        });
        return () => {
          void watcher.close();
        };
      };
    }
  }

  async stat(path: string): Promise<{ isDir: boolean } | null> {
    try {
      const s = await stat(path);
      return { isDir: s.isDirectory() };
    } catch {
      return null;
    }
  }

  async readTextFile(path: string): Promise<string | null> {
    try {
      return await readFile(path, 'utf8');
    } catch (err) {
      if ((err as NodeJS.ErrnoException).code === 'ENOENT') return null;
      throw err;
    }
  }

  /** Write atomically (temp file + rename) so readers never see half a file. */
  async writeTextFile(path: string, content: string): Promise<void> {
    await mkdir(dirname(path), { recursive: true });
    const tmp = `${path}.alto-${process.pid}-${Date.now()}.tmp`;
    await writeFile(tmp, content, 'utf8');
    await rename(tmp, path);
  }
}
