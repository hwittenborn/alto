import { expect, test } from 'vitest';
import { isNewer } from '../src/version';

test('compares versions by number', () => {
  expect(isNewer('0.14.0', '0.13.0')).toBe(true);
  expect(isNewer('0.13.10', '0.13.9')).toBe(true);
  expect(isNewer('1.0.0', '0.99.9')).toBe(true);
  expect(isNewer('0.13.0', '0.13.0')).toBe(false);
  expect(isNewer('0.12.9', '0.13.0')).toBe(false);
  expect(isNewer('0.9.0', '0.13.0')).toBe(false);
});

test('never offers something that is not a plain version', () => {
  for (const version of ['', 'nightly', '0.14', '0.14.0-beta.1', 'v0.14.0']) {
    expect(isNewer(version, '0.13.0')).toBe(false);
  }
});
