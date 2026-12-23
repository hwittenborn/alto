import { describe, expect, it } from 'vitest';
import { progressTracker } from '../src/combined-progress.ts';
import type { FolderView } from '../src/state.ts';

const MB = 1_000_000;

function folder(id: string, phase: FolderView['runtime']['phase'], done = 0, total = 0): FolderView {
  const progress =
    phase === 'syncing' ? { done, total, current: [], bytesDone: done * MB, bytesTotal: total * MB, speed: 0 } : null;
  return {
    id,
    remote: 'Drive',
    localPath: `/${id}`,
    remotePath: id,
    addedAt: 0,
    runtime: { phase, message: null, lastCheckedAt: null, progress, issues: [] },
  };
}

/** The value after each of these states in turn. */
function follow(states: FolderView[][]): (number | null)[] {
  return states.map(progressTracker());
}

describe('progressTracker', () => {
  it('keeps counting a folder that finished', () => {
    expect(
      follow([
        [folder('a', 'checking'), folder('b', 'checking')],
        [folder('a', 'syncing', 5, 5), folder('b', 'syncing', 5, 15)],
        [folder('a', 'idle'), folder('b', 'syncing', 5, 15)],
        [folder('a', 'idle'), folder('b', 'syncing', 15, 15)],
        [folder('a', 'idle'), folder('b', 'idle')],
      ]),
    ).toEqual([null, 0.5, 0.5, 1, null]);
  });

  it('waits when a folder turns out to have more to do', () => {
    expect(
      follow([
        [folder('a', 'syncing', 8, 10), folder('b', 'checking')],
        [folder('a', 'syncing', 9, 10), folder('b', 'syncing', 0, 10)],
        [folder('a', 'idle'), folder('b', 'syncing', 8, 10)],
      ]),
    ).toEqual([0.8, 0.8, 0.9]);
  });

  it('starts over with the next sync', () => {
    expect(follow([[folder('a', 'syncing', 10, 10)], [folder('a', 'idle')], [folder('a', 'syncing', 1, 10)]])).toEqual([
      1,
      null,
      0.1,
    ]);
  });

  it('never drops, however the folders overlap', () => {
    const sizes = [6, 10, 14, 6];
    const states = Array.from({ length: 24 }, (_, tick) =>
      sizes.map((size, i) => {
        const done = tick - i * 2;
        return done < 0
          ? folder(`${i}`, 'checking')
          : done > size
            ? folder(`${i}`, 'idle')
            : folder(`${i}`, 'syncing', done, size);
      }),
    );
    const values = follow(states).filter((v) => v !== null);
    expect(values).toEqual([...values].sort((a, b) => a - b));
    expect(values.at(-1)).toBe(1);
  });
});
