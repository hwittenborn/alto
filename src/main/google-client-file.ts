import { readFile, watch } from 'node:fs/promises';
import path from 'node:path';

let waiting = new AbortController();

/**
 * Wait for the client file that Google's setup downloads to appear in `dir`,
 * and return its text, or null when stopped or when another wait takes over.
 */
export async function waitForGoogleClientFile(dir: string): Promise<string | null> {
  waiting.abort();
  const { signal } = (waiting = new AbortController());
  try {
    for await (const { filename } of watch(dir, { signal })) {
      if (!filename || !/^client_secret_.*\.json$/.test(filename)) continue;
      try {
        const text = await readFile(path.join(dir, filename), 'utf8');
        JSON.parse(text);
        return text;
      } catch {
        // Not all there yet: writing the rest is another event.
      }
    }
  } catch {
    // Stopped, or no Downloads folder: the file can still be chosen by hand.
  }
  return null;
}

export const stopWaitingForGoogleClientFile = () => waiting.abort();
