import { watch, type FSWatcher } from 'node:fs';
import { readFile } from 'node:fs/promises';
import path from 'node:path';

/** What the Google Cloud console names the client file it downloads (`client_secret_<client id>.json`, maybe with ` (1)`). */
const CLIENT_FILE = /^client_secret_.*\.json$/;

let waiting: { watcher: FSWatcher; finish(text: string | null): void } | null = null;

/**
 * Wait for the Google Cloud console's client file to appear in `dir` (the
 * Downloads folder), and resolve with its text. Resolves with null when
 * stopped, or when another wait takes over.
 */
export function waitForGoogleClientFile(dir: string): Promise<string | null> {
  stopWaitingForGoogleClientFile();
  return new Promise((resolve) => {
    let done = false;
    const finish = (text: string | null) => {
      if (done) return;
      done = true;
      watcher.close();
      if (waiting?.watcher === watcher) waiting = null;
      resolve(text);
    };
    // Browsers download to a temporary name and rename it when it's complete,
    // so a matching name means the file is all there. Read it once it parses,
    // in case a browser writes it in place.
    const check = async (name: string, attempt = 0) => {
      if (done || !CLIENT_FILE.test(name)) return;
      const text = await readFile(path.join(dir, name), 'utf8').catch(() => null);
      if (text === null) return;
      try {
        JSON.parse(text);
        finish(text);
      } catch {
        if (attempt < 10) setTimeout(() => void check(name, attempt + 1), 300);
      }
    };
    let watcher: FSWatcher;
    try {
      watcher = watch(dir, (_event, name) => {
        if (name) void check(name.toString());
      });
    } catch {
      // No Downloads folder: the file can still be chosen by hand.
      resolve(null);
      return;
    }
    watcher.on('error', () => finish(null));
    waiting = { watcher, finish };
  });
}

export function stopWaitingForGoogleClientFile(): void {
  waiting?.finish(null);
}
