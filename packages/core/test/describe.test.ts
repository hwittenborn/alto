import { describe, expect, it } from 'vitest';
import { timeAgo } from '../src/describe.ts';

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
