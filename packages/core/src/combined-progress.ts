import { isBusy } from './describe.ts';
import type { FolderProgress } from './sync/folder.ts';
import type { FolderView } from './state.ts';

type Part = Pick<FolderProgress, 'done' | 'total' | 'bytesDone' | 'bytesTotal'>;

/** Several folders' syncs, followed as one from when the first starts until the last ends. */
interface CombinedProgress {
  /** From 0 to 1, and never less than before. Null while nothing is being transferred. */
  value: number | null;
  /** What each folder has done so far, by ID. */
  parts: Record<string, Part>;
}

const NO_PROGRESS: CombinedProgress = { value: null, parts: {} };

function fraction(parts: Part[]): number {
  const sum = (key: keyof Part) => parts.reduce((n, part) => n + part[key], 0);
  // By size when it's known, so one large file fills the bar as it goes.
  const [done, total] = sum('bytesTotal') > 0 ? [sum('bytesDone'), sum('bytesTotal')] : [sum('done'), sum('total')];
  return total > 0 ? Math.min(1, done / total) : 0;
}

/**
 * The progress of `folders` together, given what it was before. Folders that
 * finish count as done until all of them are: leaving them out would send the
 * bar backwards. So would a folder that only now finds what it has to transfer,
 * and there the bar waits until the rest catches up.
 */
function combineProgress(before: CombinedProgress, folders: FolderView[]): CombinedProgress {
  if (!folders.some(isBusy)) return NO_PROGRESS;

  const parts: Record<string, Part> = {};
  for (const folder of folders) {
    const { phase, progress } = folder.runtime;
    const known = before.parts[folder.id];
    if (phase === 'syncing' && progress) {
      const { done, total, bytesDone, bytesTotal } = progress;
      parts[folder.id] = { done, total, bytesDone, bytesTotal };
    } else if (known) {
      parts[folder.id] = phase === 'idle' ? { ...known, done: known.total, bytesDone: known.bytesTotal } : known;
    }
  }
  const all = Object.values(parts);
  if (all.length === 0) return NO_PROGRESS;
  return { value: Math.max(before.value ?? 0, fraction(all)), parts };
}

/** Follows folders' progress together, from 0 to 1: call it with them each time they change. */
export function progressTracker(): (folders: FolderView[]) => number | null {
  let combined = NO_PROGRESS;
  return (folders) => (combined = combineProgress(combined, folders)).value;
}
