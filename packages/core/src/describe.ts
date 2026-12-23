/**
 * Presentation helpers shared by every Alto UI (desktop today, mobile later):
 * turn engine state into human readable text.
 */

import { DEFAULT_LOCALE, type Locale, type MessageKey, t } from './i18n/index.ts';
import { baseName, formatLocalPath, formatRemotePath } from './paths.ts';
import type { FolderView, OverallStatus } from './state.ts';
import type { FolderProgress, TransferOp } from './sync/folder.ts';
import type { SyncIssue } from './sync/issues.ts';
import type { ConflictReason } from './sync/types.ts';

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
const OP_KEYS: Record<TransferOp, { one: MessageKey; many: MessageKey }> = {
  upload: { one: 'op.upload.one', many: 'op.upload.many' },
  download: { one: 'op.download.one', many: 'op.download.many' },
  'delete-local': { one: 'op.deleteLocal.one', many: 'op.deleteLocal.many' },
  'delete-remote': { one: 'op.deleteRemote.one', many: 'op.deleteRemote.many' },
  'mkdir-local': { one: 'op.mkdirLocal.one', many: 'op.mkdirLocal.many' },
  'mkdir-remote': { one: 'op.mkdirRemote.one', many: 'op.mkdirRemote.many' },
  verify: { one: 'op.verify.one', many: 'op.verify.many' },
};

function formatOpLabel(op: TransferOp, target: string | number, locale: Locale): string {
  const keys = OP_KEYS[op];
  return typeof target === 'string' ? t(locale, keys.one, { name: target }) : t(locale, keys.many, { count: target });
}

/** One-line status for a folder ("Files are synced.", "Downloading 'a.txt'…"). */
export function folderStatusText(folder: FolderView, locale: Locale = DEFAULT_LOCALE): string {
  const { phase, message, progress, issues } = folder.runtime;
  switch (phase) {
    case 'checking':
      return t(locale, 'status.checking');
    case 'syncing': {
      const current = progress?.current ?? [];
      if (current.length === 0) return t(locale, 'status.syncing');
      const ops = new Set(current.map((c) => c.op));
      if (current.length === 1) return formatOpLabel(current[0]!.op, baseName(current[0]!.path), locale);
      return ops.size === 1
        ? formatOpLabel(current[0]!.op, current.length, locale)
        : t(locale, 'status.syncingItems', { count: current.length });
    }
    case 'offline':
      return t(locale, 'status.offline');
    case 'error':
      return message ?? t(locale, 'status.errorFallback');
    case 'paused':
      return t(locale, 'status.paused');
    default:
      if (issues.length > 0) return attentionText(issues.length, locale);
      return folder.runtime.lastCheckedAt === null ? t(locale, 'status.awaiting') : t(locale, 'status.synced');
  }
}

/** "15.7 MB of 65.0 MB · 3.8 MB/s", when the sizes of what's transferred are known. */
export function progressBytesText(progress: FolderProgress, locale: Locale = DEFAULT_LOCALE): string | null {
  if (progress.bytesTotal <= 0) return null;
  const done = formatBytes(progress.bytesDone);
  const total = formatBytes(progress.bytesTotal);
  return progress.speed > 0
    ? t(locale, 'progress.bytesWithSpeed', { done, total, speed: formatBytes(progress.speed) })
    : t(locale, 'progress.bytes', { done, total });
}

/** "4 of 6 items" done. */
export function progressCountText(progress: FolderProgress, locale: Locale = DEFAULT_LOCALE): string {
  return t(locale, progress.total === 1 ? 'progress.count.one' : 'progress.count.many', {
    done: progress.done,
    total: progress.total,
  });
}

/** How far along a sync is (0–1): by bytes when the sizes are known, so one large file fills it as it goes. */
export function progressFraction(progress: FolderProgress): number {
  if (progress.total <= 0) return 0;
  return Math.min(
    1,
    progress.bytesTotal > 0 ? progress.bytesDone / progress.bytesTotal : progress.done / progress.total,
  );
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
export function overallStatus(folders: FolderView[], locale: Locale = DEFAULT_LOCALE): OverallStatus {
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

  if (folders.length === 0) return status('done', t(locale, 'overall.none'));
  const busy = folders.filter((f) => f.runtime.phase === 'checking' || f.runtime.phase === 'syncing');
  if (busy.length === 1) return status('syncing', t(locale, 'overall.syncingOne', { name: folderName(busy[0]!) }));
  if (busy.length > 1) return status('syncing', t(locale, 'overall.syncingMany', { count: busy.length }));
  if (active.length === 0) return status('paused', t(locale, 'overall.paused'));
  const problems = issues + folders.filter((f) => f.runtime.phase === 'error').length;
  if (problems > 0) return status('warning', attentionText(problems, locale), problems);
  const offline = [...new Set(active.filter((f) => f.runtime.phase === 'offline').map((f) => f.remote))];
  if (offline.length === 1) return status('offline', t(locale, 'overall.offlineOne', { remote: offline[0]! }));
  if (offline.length > 1) return status('offline', t(locale, 'overall.offlineMany', { count: offline.length }));
  if (lastCheckedAt === null) return status('loading', t(locale, 'overall.awaiting'));
  return status('done', t(locale, 'overall.done'));
}

/** "just now", "2 minutes ago". */
export function timeAgo(timestamp: number, now = Date.now(), locale: Locale = DEFAULT_LOCALE): string {
  const seconds = Math.round((now - timestamp) / 1000);
  if (seconds < 45) return t(locale, 'time.justNow');
  const rtf = new Intl.RelativeTimeFormat(locale, { numeric: 'auto' });
  const minutes = Math.round(seconds / 60);
  if (minutes < 60) return rtf.format(-minutes, 'minute');
  const hours = Math.round(minutes / 60);
  if (hours < 24) return rtf.format(-hours, 'hour');
  return rtf.format(-Math.round(hours / 24), 'day');
}

/** "Last checked 2 minutes ago". */
export function lastCheckedText(timestamp: number, now = Date.now(), locale: Locale = DEFAULT_LOCALE): string {
  return t(locale, 'time.lastChecked', { time: timeAgo(timestamp, now, locale) });
}

/** Why the item called `name` is in conflict. */
export function conflictText(reason: ConflictReason, name: string, locale: Locale = DEFAULT_LOCALE): string {
  switch (reason) {
    case 'type-mismatch':
      return t(locale, 'conflict.typeMismatch', { name });
    case 'both-created':
      return t(locale, 'conflict.bothCreated', { name });
    default:
      return t(locale, 'conflict.bothModified', { name });
  }
}

/** "1 item needs your attention." */
export function attentionText(count: number, locale: Locale = DEFAULT_LOCALE): string {
  return count === 1 ? t(locale, 'attention.one') : t(locale, 'attention.many', { count });
}

/** "~/Documents → /Documents". */
export function folderTitle(folder: FolderView, homeDir: string): { local: string; remote: string } {
  return { local: formatLocalPath(folder.localPath, homeDir), remote: formatRemotePath(folder.remotePath) };
}

/** Title + subtitle for an issue row. */
export function describeIssue(
  issue: SyncIssue,
  folder: FolderView,
  homeDir: string,
  locale: Locale = DEFAULT_LOCALE,
): {
  title: string;
  subtitle: string;
} {
  switch (issue.kind) {
    case 'conflict':
      return { title: issue.path, subtitle: conflictText(issue.reason, baseName(issue.path), locale) };
    case 'error':
      return { title: issue.path || formatLocalPath(folder.localPath, homeDir), subtitle: issue.message };
    case 'mass-deletion':
      return {
        title: t(locale, issue.side === 'local' ? 'issue.massDeletion.local.title' : 'issue.massDeletion.remote.title', {
          count: issue.count,
        }),
        subtitle: t(
          locale,
          issue.side === 'local' ? 'issue.massDeletion.local.subtitle' : 'issue.massDeletion.remote.subtitle',
        ),
      };
  }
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
