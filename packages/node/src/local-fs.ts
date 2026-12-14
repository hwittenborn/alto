import { lstat, mkdir, readdir, readFile, rename, stat, writeFile } from 'node:fs/promises';
import { homedir } from 'node:os';
import { dirname, join, relative, resolve } from 'node:path';
import type { Listing, LocalFs } from '@alto/core';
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
}

export class NodeLocalFs implements LocalFs {
  readonly homeDir: string;
  readonly trash?: (path: string) => Promise<void>;
  readonly watch?: (path: string, onChange: (relPath?: string) => void) => () => void;

  constructor(options: NodeLocalFsOptions = {}) {
    this.homeDir = options.homeDir ?? homedir();
    this.trash = options.trash;
    if (options.watch !== false) {
      this.watch = (path, onChange) => {
        const watcher = chokidarWatch(path, {
          ignoreInitial: true,
          // rclone writes downloads to `*.partial` files first; ignore them.
          ignored: (p: string) => /\.[0-9a-z]{6,}\.partial$/i.test(p),
          // Every change is reported right away: files still being written
          // are held back by the sync engine (SETTLE_TIME). chokidar's
          // awaitWriteFinish would drop the deletion of a file it hadn't
          // reported yet, which a sync may have uploaded already.
        });
        watcher.on('all', (_event, changed) => onChange(relative(path, changed)));
        watcher.on('error', () => {});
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

  async listDir(root: string, signal?: AbortSignal): Promise<Listing> {
    const checkAborted = () => {
      if (signal?.aborted) {
        throw signal.reason ?? new DOMException('Aborted', 'AbortError');
      }
    };
    checkAborted();

    const listing: Listing = new Map();
    const stack: Array<{ dir: string; prefix: string }> = [{ dir: root, prefix: '' }];
    let processed = 0;
    const CONCURRENCY = 16;

    while (stack.length > 0) {
      checkAborted();
      const { dir, prefix } = stack.pop()!;
      let entries;
      try {
        entries = await readdir(dir, { withFileTypes: true });
      } catch {
        continue;
      }

      const relevant = entries.filter((e) => !e.isSymbolicLink() && (e.isFile() || e.isDirectory()));
      for (let i = 0; i < relevant.length; i += CONCURRENCY) {
        checkAborted();
        const chunk = relevant.slice(i, i + CONCURRENCY);
        await Promise.all(
          chunk.map(async (entry) => {
            const full = join(dir, entry.name);
            const rel = prefix ? `${prefix}/${entry.name}` : entry.name;
            try {
              const s = await lstat(full, { bigint: true });
              if (s.isSymbolicLink()) return;
              const isDir = s.isDirectory();
              listing.set(rel, {
                isDir,
                size: isDir ? -1 : Number(s.size),
                mtime: Number(s.mtimeNs / 1_000_000n),
              });
              if (isDir) stack.push({ dir: full, prefix: rel });
            } catch {
              // Ignore vanished or unreadable entries
            }
          }),
        );
        processed += chunk.length;
        if (processed % 500 < CONCURRENCY) {
          await new Promise<void>((r) => setTimeout(r, 2));
          checkAborted();
        }
      }
    }

    return listing;
  }

  async listDirShallow(root: string, relDir: string, signal?: AbortSignal): Promise<Listing> {
    if (signal?.aborted) {
      throw signal.reason ?? new DOMException('Aborted', 'AbortError');
    }
    const targetDir = relDir ? join(root, relDir) : root;
    const listing: Listing = new Map();
    let entries;
    try {
      entries = await readdir(targetDir, { withFileTypes: true });
    } catch {
      return listing;
    }

    const relevant = entries.filter((e) => !e.isSymbolicLink() && (e.isFile() || e.isDirectory()));
    const CONCURRENCY = 16;
    for (let i = 0; i < relevant.length; i += CONCURRENCY) {
      if (signal?.aborted) {
        throw signal.reason ?? new DOMException('Aborted', 'AbortError');
      }
      const chunk = relevant.slice(i, i + CONCURRENCY);
      await Promise.all(
        chunk.map(async (entry) => {
          const full = join(targetDir, entry.name);
          const rel = relDir ? `${relDir}/${entry.name}` : entry.name;
          try {
            const s = await lstat(full, { bigint: true });
            if (s.isSymbolicLink()) return;
            const isDir = s.isDirectory();
            listing.set(rel, {
              isDir,
              size: isDir ? -1 : Number(s.size),
              mtime: Number(s.mtimeNs / 1_000_000n),
            });
          } catch {
            // Ignore vanished or unreadable entries
          }
        }),
      );
    }
    return listing;
  }

  async hasMoreEntries(root: string, limit: number, signal?: AbortSignal): Promise<boolean> {
    const stack = [root];
    let count = 0;
    let dirs = 0;
    while (stack.length > 0) {
      if (signal?.aborted) {
        throw signal.reason ?? new DOMException('Aborted', 'AbortError');
      }
      const current = stack.pop()!;
      let entries;
      try {
        entries = await readdir(current, { withFileTypes: true });
      } catch {
        continue;
      }
      for (const entry of entries) {
        if (entry.isSymbolicLink()) continue;
        if (!entry.isFile() && !entry.isDirectory()) continue;
        count++;
        if (count >= limit) return true;
        if (entry.isDirectory()) stack.push(join(current, entry.name));
      }
      dirs++;
      if (dirs % 200 === 0) await new Promise<void>((r) => setImmediate(r));
    }
    return false;
  }

  async countLocalStats(root: string, signal?: AbortSignal): Promise<{ files: number; bytes: number }> {
    const checkAborted = () => {
      if (signal?.aborted) {
        throw signal.reason ?? new DOMException('Aborted', 'AbortError');
      }
    };
    checkAborted();

    const stack = [root];
    let files = 0;
    let bytes = 0;
    let processed = 0;
    const CONCURRENCY = 16;

    while (stack.length > 0) {
      checkAborted();
      const dir = stack.pop()!;
      let entries;
      try {
        entries = await readdir(dir, { withFileTypes: true });
      } catch {
        continue;
      }

      const fileNames: string[] = [];
      for (const entry of entries) {
        if (entry.isSymbolicLink()) continue;
        if (entry.isDirectory()) {
          stack.push(join(dir, entry.name));
        } else if (entry.isFile()) {
          fileNames.push(entry.name);
        }
      }

      for (let i = 0; i < fileNames.length; i += CONCURRENCY) {
        checkAborted();
        const chunk = fileNames.slice(i, i + CONCURRENCY);
        await Promise.all(
          chunk.map(async (name) => {
            try {
              const s = await lstat(join(dir, name), { bigint: true });
              if (!s.isSymbolicLink() && s.isFile()) {
                files++;
                bytes += Number(s.size);
              }
            } catch {
              // Ignore vanished or unreadable entries
            }
          }),
        );
        processed += chunk.length;
        if (processed % 500 < CONCURRENCY) {
          await new Promise<void>((r) => setTimeout(r, 2));
          checkAborted();
        }
      }
    }

    return { files, bytes };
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
