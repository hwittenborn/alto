import type { ConventionalCommit } from 'release-please';
import { readFileSync } from 'node:fs';
import { expect, test } from 'vitest';
import { addRelease, toSections } from '../src/metainfo.ts';

const SECTIONS = [
  { type: 'feat', section: 'Added' },
  { type: 'fix', section: 'Fixed' },
  { type: 'chore', section: 'Chores', hidden: true },
];

function commit(type: string, bareMessage: string, other: Partial<ConventionalCommit> = {}): ConventionalCommit {
  return {
    sha: '',
    message: '',
    type,
    scope: null,
    bareMessage,
    notes: [],
    references: [],
    breaking: false,
    ...other,
  };
}

test('makes notes from the commits the changelog has', () => {
  const sections = toSections(
    [
      commit('fix', 'show `rclone` errors (#12)'),
      commit('feat', 'add Android app'),
      commit('feat', 'add a page', { scope: 'website' }),
      commit('chore', 'tidy up'),
      commit('chore', 'drop old settings', { breaking: true }),
    ],
    SECTIONS,
  );
  expect([...sections]).toEqual([
    ['Added', ['Add Android app', 'Website: add a page']],
    ['Fixed', ['Show rclone errors']],
    ['Chores', ['Drop old settings']],
  ]);
});

test("puts the release first, and changes nothing else in Alto's file", () => {
  const url = new URL('../../../apps/desktop/assets/linux/com.hunterwittenborn.Alto.metainfo.xml', import.meta.url);
  const before = readFileSync(url, 'utf8');
  const release = `    <release version="9.0.0" date="2030-01-02">
      <description>
        <p>Added</p>
        <ul>
          <li>Sync &lt;b&gt; &amp; more</li>
        </ul>
      </description>
    </release>
`;
  expect(addRelease(before, '9.0.0', '2030-01-02', new Map([['Added', ['Sync <b> & more']]]))).toBe(
    before.replace('  <releases>\n', `  <releases>\n${release}`),
  );
});
