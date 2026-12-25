import { describe, expect, it } from 'vitest';
import { folderStatusIcon, folderStatusText, timeAgo } from '../src/describe.ts';
import type { FolderView } from '../src/state.ts';

describe('timeAgo', () => {
  const now = Date.UTC(2026, 0, 10);
  const SECOND = 1000;
  const MINUTE = 60 * SECOND;
  const HOUR = 60 * MINUTE;
  it.each([
    [0, 'just now'],
    [44 * SECOND, 'just now'],
    [45 * SECOND, '1 minute ago'],
    [2 * MINUTE, '2 minutes ago'],
    [HOUR, '1 hour ago'],
    [5 * HOUR, '5 hours ago'],
    [24 * HOUR, 'yesterday'],
    [72 * HOUR, '3 days ago'],
  ])('%i ms → %s', (elapsed, text) => {
    expect(timeAgo(now - elapsed, now)).toBe(text);
  });
});

describe('folder status', () => {
  const folder = (phase: FolderView['runtime']['phase']): FolderView => ({
    id: 'docs',
    remote: 'nas',
    localPath: '/home/me/Documents',
    remotePath: 'Documents',
    addedAt: 1,
    runtime: { phase, message: null, lastCheckedAt: 1, progress: null, issues: [] },
  });
  it.each([
    ['checking', 'Waiting for Wi-Fi', 'offline'],
    ['idle', 'Waiting for Wi-Fi', 'offline'],
    ['paused', 'Syncing is paused.', 'paused'],
    ['error', 'An error occurred.', 'error'],
  ] as const)('while waiting for Wi-Fi, %s → %s', (phase, text, icon) => {
    expect(folderStatusText(folder(phase), 'Waiting for Wi-Fi')).toBe(text);
    expect(folderStatusIcon(folder(phase), 'Waiting for Wi-Fi')).toBe(icon);
  });
});
