import ignore, { type Ignore } from 'ignore';
import { ancestors, baseName, parentPath } from './paths.ts';

/**
 * Name of the exclusion files. Like `.gitignore`, one can be in any folder and
 * applies to what's inside it. They're synced themselves, so every client
 * syncing the same remote folder shares the same exclusion rules.
 */
export const EXCLUSION_FILE_NAME = '.altoignore';

/** The same for this device only, in the root of the synced folder. Its rules come last, so they win. */
export const DEVICE_EXCLUSION_FILE_NAME = '.altoignore.local';

/** Whether a change of this file can change what every other path means. */
export function isExclusionFile(relPath: string): boolean {
  return [EXCLUSION_FILE_NAME, DEVICE_EXCLUSION_FILE_NAME].includes(baseName(relPath));
}

/**
 * Paths that are never synced, regardless of user rules:
 * rclone's temporary `*.partial` files that exist while a transfer is in flight,
 * and device-only rules (anywhere: a folder inside this one may be synced on its own).
 */
const BUILTIN_EXCLUDED = [/\.[0-9a-z]{6,}\.partial$/i, /(^|\/)\.altoignore\.local$/];

/** A pattern of the exclusion file in `folder`, as one for the root. */
function fromRoot(folder: string, pattern: string): string {
  if (folder === '' || pattern.startsWith('#')) return pattern;
  const [, not, body] = /^(!?)(.*)$/s.exec(pattern)!;
  // A slash before the end ties a pattern to its folder. Otherwise it matches at any depth.
  const anchored = /\/./.test(body!.trimEnd());
  // Only paths in this folder are matched, so `?` will do for characters with a meaning in patterns.
  return `${not}/${folder.replace(/[\\*?[\]\s]/g, '?')}/${anchored ? body!.replace(/^\//, '') : `**/${body}`}`;
}

/**
 * A compiled set of exclusion rules (gitignore semantics via the `ignore` package).
 *
 * Paths are relative to the root of the sync folder, use `/` separators and
 * have no leading slash. Excluding a folder excludes everything inside it.
 */
export class Exclusions {
  /** The rules inside each folder with an exclusion file: those of the folders above it, then its own. */
  private readonly folders = new Map<string, { patterns: string[]; matcher: Ignore }>();
  private readonly devicePatterns: readonly string[];

  constructor(patterns: readonly string[] = [], devicePatterns: readonly string[] = []) {
    this.devicePatterns = devicePatterns;
    this.add('', patterns);
  }

  /** Add the exclusion file in `folder`. Those in the folders above it have to be added before. */
  add(folder: string, patterns: readonly string[]): void {
    const own = patterns.filter((p) => p.trim() !== '').map((p) => fromRoot(folder, p));
    const all = [...(this.rulesIn(folder)?.patterns ?? []), ...own];
    const matcher = ignore({ allowRelativePaths: true }).add([...all, ...this.devicePatterns]);
    this.folders.set(folder, { patterns: all, matcher });
  }

  private rulesIn(folder: string) {
    const nearest = [folder, ...ancestors(folder)].find((f) => this.folders.has(f));
    return this.folders.get(nearest ?? '');
  }

  /** Whether the item at `relPath` (a directory when `isDir`) is excluded. */
  isExcluded(relPath: string, isDir = false): boolean {
    if (relPath === '') return false;
    // Exclusion files are always synced, unless the folder they're in isn't.
    if (baseName(relPath) === EXCLUSION_FILE_NAME) return this.isExcluded(parentPath(relPath), true);
    if (BUILTIN_EXCLUDED.some((re) => re.test(relPath))) return true;
    const { patterns, matcher } = this.rulesIn(parentPath(relPath))!;
    if (patterns.length === 0 && this.devicePatterns.length === 0) return false;
    return matcher.ignores(isDir ? `${relPath}/` : relPath);
  }
}

/** Split exclusion file text into lines (keeps comments and order). */
export function parseExclusionFile(text: string): string[] {
  if (text.trim() === '') return [];
  const lines = text
    .replace(/^\uFEFF/, '')
    .replace(/\r\n/g, '\n')
    .split('\n');
  if (lines[lines.length - 1] === '') lines.pop();
  return lines;
}

/** Serialize exclusion patterns into file contents. */
export function serializeExclusionFile(patterns: readonly string[]): string {
  const cleaned = patterns.map((p) => p.replace(/[\r\n]/g, ''));
  return cleaned.length === 0 ? '' : `${cleaned.join('\n')}\n`;
}

/**
 * Validate a single exclusion pattern for the editor UI. Returns an error
 * message key, or null when the pattern is acceptable.
 */
export function validateExclusionPattern(pattern: string): string | null {
  if (pattern.trim() === '') return "The pattern can't be empty.";
  if (/[\r\n]/.test(pattern)) return "The pattern can't contain line breaks.";
  if (pattern !== pattern.trimStart()) return "The pattern can't start with a space.";
  if (pattern.startsWith('#')) return null; // comment line
  if (/(^|[^\\])\[(?![^\]]*\])/.test(pattern)) return "The pattern has an unclosed '['.";
  return null;
}
