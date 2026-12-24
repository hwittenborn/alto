/**
 * Presentation helpers shared by every Alto UI (desktop today, mobile later):
 * turn engine state into human readable text.
 */

import type { HistoryEntry, HistoryFilter, HistoryResolution } from './history.ts';
import { baseName, formatLocalPath, formatRemotePath } from './paths.ts';
import type { FolderView, OverallStatus, RemoteView } from './state.ts';
import type { FolderProgress, TransferOp } from './sync/folder.ts';
import type { SyncIssue } from './sync/issues.ts';
import type { ConflictReason, ItemState } from './sync/types.ts';

export type StatusIcon = 'awaiting' | 'syncing' | 'synced' | 'warning' | 'offline' | 'error' | 'paused';

/** Icon to show next to a folder. */
export function folderStatusIcon(folder: FolderView): StatusIcon {
  const { phase, issues, lastCheckedAt } = folder.runtime;
  switch (phase) {
    case 'checking':
    case 'syncing':
      return 'syncing';
    case 'offline':
      return 'offline';
    case 'error':
      return 'error';
    case 'paused':
      return 'paused';
    default:
      if (issues.length > 0) return 'warning';
      return lastCheckedAt === null ? 'awaiting' : 'synced';
  }
}

/** What each kind of transfer is doing: to one item, or to `count` of them. */
const opLabel: Record<TransferOp, (name: string | number) => string> = {
  upload: (n) => (typeof n === 'string' ? `Uploading '${n}'…` : `Uploading ${n} files…`),
  download: (n) => (typeof n === 'string' ? `Downloading '${n}'…` : `Downloading ${n} files…`),
  'delete-local': (n) => (typeof n === 'string' ? `Removing '${n}'…` : `Removing ${n} items…`),
  'delete-remote': (n) =>
    typeof n === 'string' ? `Removing '${n}' from the server…` : `Removing ${n} items from the server…`,
  'mkdir-local': (n) => (typeof n === 'string' ? `Creating '${n}'…` : `Creating ${n} folders…`),
  'mkdir-remote': (n) =>
    typeof n === 'string' ? `Creating '${n}' on the server…` : `Creating ${n} folders on the server…`,
  verify: (n) => (typeof n === 'string' ? `Comparing '${n}'…` : `Comparing ${n} files…`),
};

/** One-line status for a folder ("Files are synced.", "Downloading 'a.txt'…"). */
export function folderStatusText(folder: FolderView): string {
  const { phase, message, progress, issues } = folder.runtime;
  switch (phase) {
    case 'checking':
      return 'Checking for changes…';
    case 'syncing': {
      const current = progress?.current ?? [];
      if (current.length === 0) return 'Syncing…';
      const ops = new Set(current.map((c) => c.op));
      if (current.length === 1) return opLabel[current[0]!.op](baseName(current[0]!.path));
      return ops.size === 1 ? opLabel[current[0]!.op](current.length) : `Syncing ${current.length} items…`;
    }
    case 'offline':
      return 'Unable to connect to the server. Retrying…';
    case 'error':
      return message ?? 'An error occurred.';
    case 'paused':
      return 'Syncing is paused.';
    default:
      if (issues.length > 0) return attentionText(issues.length);
      return folder.runtime.lastCheckedAt === null ? 'Awaiting sync check…' : 'Files are synced.';
  }
}

/** "15.7 MB of 65.0 MB · 3.8 MB/s", when the sizes of what's transferred are known. */
export function progressBytesText(progress: FolderProgress): string | null {
  if (progress.bytesTotal <= 0) return null;
  const text = `${formatBytes(progress.bytesDone)} of ${formatBytes(progress.bytesTotal)}`;
  return progress.speed > 0 ? `${text} · ${formatBytes(progress.speed)}/s` : text;
}

/** "4 of 6 items" done. */
export function progressCountText(progress: FolderProgress): string {
  return `${progress.done} of ${progress.total} ${progress.total === 1 ? 'item' : 'items'}`;
}

/** How far along a sync is (0–1): by bytes when the sizes are known, so one large file fills it as it goes. */
export function progressFraction(progress: FolderProgress): number {
  if (progress.total <= 0) return 0;
  return Math.min(
    1,
    progress.bytesTotal > 0 ? progress.bytesDone / progress.bytesTotal : progress.done / progress.total,
  );
}

/** What a folder is transferring, or null. */
export function activeProgress({ runtime: { phase, progress } }: FolderView): FolderProgress | null {
  return phase === 'syncing' && progress && progress.total > 0 ? progress : null;
}

export function isBusy({ runtime: { phase } }: FolderView): boolean {
  return phase === 'checking' || phase === 'syncing';
}

/** How many things in these folders need the user, paused folders included. */
export function countProblems(folders: FolderView[]): number {
  return folders.reduce((n, { runtime }) => n + runtime.issues.length + (runtime.phase === 'error' ? 1 : 0), 0);
}

/** A folder's name: its local folder's. */
function folderName(folder: FolderView): string {
  return baseName(folder.localPath) || folder.localPath;
}

/**
 * Alto's status across all folders, for the tray. The first of these that
 * applies:
 *
 * 1. `syncing`: a folder is being checked or synced.
 * 2. `paused`: every folder is paused.
 * 3. `warning`: something needs the user (an issue), or a folder can't sync.
 * 4. `offline`: a folder can't reach its server.
 * 5. `loading`: a folder hasn't been checked yet.
 * 6. `done`: everything was in sync at the last checks.
 *
 * Paused folders only count for 2.
 */
export function overallStatus(folders: FolderView[]): OverallStatus {
  const active = folders.filter((f) => f.runtime.phase !== 'paused');
  const checks = active.map((f) => f.runtime.lastCheckedAt);
  const lastCheckedAt = checks.length > 0 && checks.every((t) => t !== null) ? Math.min(...(checks as number[])) : null;
  const issues = folders.reduce((n, f) => n + f.runtime.issues.length, 0);
  const status = (kind: OverallStatus['kind'], message: string, count = issues): OverallStatus => ({
    kind,
    issues: count,
    message,
    lastCheckedAt,
  });

  if (folders.length === 0) return status('done', 'No folders are being synced.');
  const busy = folders.filter(isBusy);
  if (busy.length === 1) return status('syncing', `Syncing '${folderName(busy[0]!)}'…`);
  if (busy.length > 1) return status('syncing', `Syncing ${busy.length} folders…`);
  if (active.length === 0) return status('paused', 'Syncing is paused.');
  const problems = countProblems(folders);
  if (problems > 0) return status('warning', attentionText(problems), problems);
  const offline = [...new Set(active.filter((f) => f.runtime.phase === 'offline').map((f) => f.remote))];
  if (offline.length === 1) return status('offline', `Unable to connect to '${offline[0]}'.`);
  if (offline.length > 1) return status('offline', `Unable to connect to ${offline.length} servers.`);
  if (lastCheckedAt === null) return status('loading', 'Awaiting sync checks…');
  return status('done', 'All files are synced.');
}

/** "just now", "2 minutes ago". By hand, as Hermes (React Native) may not have `Intl.RelativeTimeFormat`. */
export function timeAgo(timestamp: number, now = Date.now()): string {
  const ago = (count: number, unit: string) => `${count} ${unit}${count === 1 ? '' : 's'} ago`;
  const seconds = Math.round((now - timestamp) / 1000);
  if (seconds < 45) return 'just now';
  const minutes = Math.round(seconds / 60);
  if (minutes < 60) return ago(minutes, 'minute');
  const hours = Math.round(minutes / 60);
  if (hours < 24) return ago(hours, 'hour');
  const days = Math.round(hours / 24);
  return days === 1 ? 'yesterday' : ago(days, 'day');
}

/** "Last checked 2 minutes ago". */
export function lastCheckedText(timestamp: number, now = Date.now()): string {
  return `Last checked ${timeAgo(timestamp, now)}`;
}

/** Why the item called `name` is in conflict. */
export function conflictText(reason: ConflictReason, name: string): string {
  switch (reason) {
    case 'type-mismatch':
      return `'${name}' is a file on one side and a folder on the other.`;
    case 'both-created':
      return `Different items named '${name}' were added here and on the server.`;
    default:
      return `'${name}' was changed both here and on the server since the last sync.`;
  }
}

/** "1 item needs your attention." */
export function attentionText(count: number): string {
  return count === 1 ? '1 item needs your attention.' : `${count} items need your attention.`;
}

/** "~/Documents → /Documents". */
export function folderTitle(folder: FolderView, homeDir: string): { local: string; remote: string } {
  return { local: formatLocalPath(folder.localPath, homeDir), remote: formatRemotePath(folder.remotePath) };
}

/** Title + subtitle for an issue row. `device` is what Alto runs on: "computer" or "phone". */
export function describeIssue(
  issue: SyncIssue,
  folder: FolderView,
  homeDir: string,
  device = 'computer',
): {
  title: string;
  subtitle: string;
} {
  switch (issue.kind) {
    case 'conflict':
      return { title: issue.path, subtitle: conflictText(issue.reason, baseName(issue.path)) };
    case 'error':
      return { title: issue.path || formatLocalPath(folder.localPath, homeDir), subtitle: issue.message };
    case 'mass-deletion':
      return {
        title:
          issue.side === 'local'
            ? `${issue.count} files were deleted on the server`
            : `${issue.count} files were deleted on this ${device}`,
        subtitle:
          issue.side === 'local'
            ? `Confirm before they are also deleted on this ${device}.`
            : 'Confirm before they are also deleted on the server.',
      };
  }
}

/** What the dialog for an issue asks. */
export function issueQuestion(issue: SyncIssue, device = 'computer'): { title: string; body: string } {
  switch (issue.kind) {
    case 'conflict':
      return { title: 'Choose which version to keep', body: conflictText(issue.reason, baseName(issue.path)) };
    case 'error':
      return {
        title: 'Dismiss error?',
        body: `${issue.message}\n\nIt's shown again if it happens on the next sync.`,
      };
    case 'mass-deletion': {
      const { side, count, total } = issue;
      const [here, there] = side === 'local' ? [`this ${device}`, 'the server'] : ['the server', `this ${device}`];
      return {
        title: `Delete ${count} files on ${here}?`,
        body: `${count} of ${total} synced files were deleted on ${there}. Delete them on ${here} as well, or restore them on ${there}?`,
      };
    }
  }
}

/** The filters for history, in the order they're shown. */
export const HISTORY_FILTER_LABELS: Array<[filter: HistoryFilter | 'all', label: string]> = [
  ['all', 'All'],
  ['deletions', 'Deletions'],
  ['conflicts', 'Conflicts'],
  ['errors', 'Errors'],
];

/** What happened to the item of a history entry. */
export function historyText({ kind, path, size, items, detail }: HistoryEntry, device = 'computer'): string {
  const ofSize = size === undefined ? '' : ` · ${formatBytes(size)}`;
  const inside = items ? ` · ${items} ${items === 1 ? 'item' : 'items'} inside` : '';
  switch (kind) {
    case 'upload':
      return `Uploaded${ofSize}`;
    case 'download':
      return `Downloaded${ofSize}`;
    case 'delete-local':
      return `Deleted on the server, then on this ${device}${inside}`;
    case 'delete-remote':
      return `Deleted on this ${device}, then on the server${inside}`;
    case 'conflict':
      return conflictText(detail as ConflictReason, baseName(path));
    case 'resolve': {
      const how: Record<HistoryResolution, string> = {
        local: `kept the version from this ${device}`,
        remote: 'kept the version from the server',
        both: 'kept both versions',
        gone: 'it was deleted on both sides',
        'local-only': `it was only left on this ${device}`,
        'remote-only': 'it was only left on the server',
      };
      return `Conflict resolved: ${how[detail as HistoryResolution]}`;
    }
    case 'error':
      return detail ?? '';
  }
}

/** History entries by day, each with its heading: "Today", "Yesterday", "Monday, March 2". */
export function historyDays(
  entries: HistoryEntry[],
  now = Date.now(),
): Array<{ day: string; entries: HistoryEntry[] }> {
  const yesterday = new Date(now);
  yesterday.setDate(yesterday.getDate() - 1);
  const names = new Map([
    [new Date(now).toDateString(), 'Today'],
    [yesterday.toDateString(), 'Yesterday'],
  ]);
  const days: Array<{ day: string; entries: HistoryEntry[] }> = [];
  for (const entry of entries) {
    const date = new Date(entry.time);
    const day =
      names.get(date.toDateString()) ??
      date.toLocaleDateString(undefined, { weekday: 'long', month: 'long', day: 'numeric' });
    if (days.at(-1)?.day === day) days.at(-1)!.entries.push(entry);
    else days.push({ day, entries: [entry] });
  }
  return days;
}

/** "3:15 PM". */
export function timeText(timestamp: number): string {
  return new Date(timestamp).toLocaleTimeString(undefined, { timeStyle: 'short' });
}

/** One side of a conflict: "1.2 MB, modified Mar 4, 2026, 3:15 PM". */
export function describeItem(item: ItemState | null): string {
  if (!item) return 'Missing';
  if (item.isDir) return 'Folder';
  const when = new Date(item.mtime).toLocaleString(undefined, { dateStyle: 'medium', timeStyle: 'short' });
  return `${formatBytes(item.size)}, modified ${when}`;
}

/** "9.4 GB of 15.0 GB used", as far as the server says. */
export function usageText({ usage }: RemoteView): string | undefined {
  if (usage?.used === undefined) return undefined;
  return `${formatBytes(usage.used)}${usage.total ? ` of ${formatBytes(usage.total)}` : ''} used`;
}

const UNITS = ['B', 'KB', 'MB', 'GB', 'TB', 'PB'];

/** Human readable byte size (decimal units, like GNOME). */
export function formatBytes(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes < 0) return '';
  let value = bytes;
  let unit = 0;
  while (value >= 1000 && unit < UNITS.length - 1) {
    value /= 1000;
    unit++;
  }
  const digits = unit === 0 || value >= 100 ? 0 : 1;
  return `${value.toFixed(digits)} ${UNITS[unit]}`;
}
