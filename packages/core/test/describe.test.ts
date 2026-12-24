import { describe, expect, it } from 'vitest';
import { historyDays, historyText, timeAgo } from '../src/describe.ts';
import type { HistoryEntry } from '../src/history.ts';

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

describe('history', () => {
  const entry = (time: number, extra: Partial<HistoryEntry> = {}): HistoryEntry => ({
    id: time,
    time,
    folderId: 'docs',
    folder: '/home/me/Documents',
    kind: 'upload',
    path: 'a.txt',
    ...extra,
  });

  it('is grouped by day', () => {
    const at = (day: number, hour: number) => new Date(2026, 2, day, hour).getTime();
    const days = historyDays([entry(at(10, 9)), entry(at(10, 0)), entry(at(9, 23)), entry(at(2, 12))], at(10, 12));
    expect(days.map(({ entries }) => entries.length)).toEqual([2, 1, 1]);
    expect(days.map(({ day }) => day).slice(0, 2)).toEqual(['Today', 'Yesterday']);
    expect(days[2]!.day).toMatch(/2/);
  });

  it('says which side was first, and what was inside a folder', () => {
    expect(historyText(entry(0, { size: 1200 }))).toBe('Uploaded · 1.2 KB');
    expect(historyText(entry(0, { kind: 'delete-local', items: 12 }), 'phone')).toBe(
      'Deleted on the server, then on this phone · 12 items inside',
    );
    expect(historyText(entry(0, { kind: 'resolve', detail: 'both' }))).toBe('Conflict resolved: kept both versions');
  });
});
