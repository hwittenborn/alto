import { execFileSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { ancestors, EXCLUSION_FILE_NAME, Exclusions, parseExclusionFile } from '../src/index.ts';

/** What git ignores, with `rules` (by folder) as its `.gitignore` files. */
function gitIgnored(rules: Record<string, string>, files: string[], paths: string[]): string[] {
  const root = mkdtempSync(join(tmpdir(), 'alto-git-'));
  try {
    execFileSync('git', ['init', '-q', root]);
    for (const file of files) {
      mkdirSync(dirname(join(root, file)), { recursive: true });
      writeFileSync(join(root, file), '');
    }
    for (const [folder, text] of Object.entries(rules)) writeFileSync(join(root, folder, '.gitignore'), text);
    const output = execFileSync('git', ['check-ignore', '--no-index', '-z', '--stdin'], {
      cwd: root,
      input: `${paths.join('\0')}\0`,
      env: { ...process.env, GIT_CONFIG_GLOBAL: '/dev/null' },
    });
    return output.toString().split('\0').filter(Boolean);
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
}

const FILES = [
  'a.tmp',
  'keep.tmp',
  'build/out.o',
  'src/a.tmp',
  'src/keep.tmp',
  'src/build/out.o',
  'src/deep/a.tmp',
  'src/deep/keep.tmp',
  'src/deep/build/out.o',
  'src/deep/#notes',
  'src/deep/!bang',
  'src/deep/with space',
  'other/deep/a.tmp',
  'other/src/a.tmp',
  'odd [x]*? name/a.tmp',
  'odd [x]*? name/sub/a.tmp',
];

const CASES: Array<[string, Record<string, string>]> = [
  ['a pattern without a slash, at any depth below its file', { src: '*.tmp\n' }],
  ['a pattern with a leading slash', { src: '/a.tmp\n' }],
  ['a pattern with a slash in the middle', { src: 'deep/a.tmp\n' }],
  ['a folder pattern', { src: 'build/\n' }],
  ['a folder pattern with trailing spaces', { src: 'build/  \n' }],
  ['a folder pattern that only matches files', { src: 'a.tmp/\nkeep.tmp\n' }],
  ['globstars', { src: '**/a.tmp\n', other: 'deep/**\n' }],
  ['an anchored globstar', { src: '/**/build\n' }],
  ['re-including in a deeper file', { '': '*.tmp\n', src: '!keep.tmp\n' }],
  ['a deeper file over a shallower exception', { '': '*.tmp\n!keep.tmp\n', src: 'keep.tmp\n' }],
  ['three levels', { '': '*.tmp\n', src: '!*.tmp\n', 'src/deep': 'a.tmp\n' }],
  ['re-including a folder in a deeper file', { '': 'build/\n', src: '!build/\n' }],
  ['nothing re-included in an excluded folder', { '': 'src/\n', src: '!*\n', 'src/deep': '!a.tmp\n' }],
  ['excluding everything but one file', { src: '/*\n!/keep.tmp\n' }],
  ['escaped characters', { 'src/deep': '\\#notes\n\\!bang\nwith\\ space\n' }],
  ['comments and blank lines', { src: '# *.tmp\n\n   \nkeep.tmp\n' }],
  ['character classes', { src: '[ab].tmp\n!deep/[!b].tmp\n' }],
  ['a folder whose name looks like a pattern', { 'odd [x]*? name': '/a.tmp\n' }],
];

describe('nested exclusion files', () => {
  it.each(CASES)('match like git: %s', (_name, rules) => {
    const folders = new Set(FILES.flatMap(ancestors));
    const paths = [...folders, ...FILES];
    const exclusions = new Exclusions();
    for (const [folder, text] of Object.entries(rules)) {
      // As a sync does: from the root down, leaving out those in excluded folders.
      if (!exclusions.isExcluded(folder, true)) exclusions.add(folder, parseExclusionFile(text));
    }
    const excluded = paths.filter((path) => exclusions.isExcluded(path, folders.has(path)));
    expect(excluded.sort()).toEqual(gitIgnored(rules, FILES, paths).sort());
  });

  it('are excluded only along with their folder', () => {
    const exclusions = new Exclusions(['*', '!src/']);
    exclusions.add('src', ['*']);
    expect(exclusions.isExcluded(`src/${EXCLUSION_FILE_NAME}`)).toBe(false);
    expect(exclusions.isExcluded(`other/${EXCLUSION_FILE_NAME}`)).toBe(true);
  });
});

describe('device-only rules', () => {
  it('come after the shared ones, at any depth', () => {
    const exclusions = new Exclusions(['*.tmp'], ['!keep.tmp', 'huge/']);
    exclusions.add('src', ['keep.tmp', '!huge/']);
    expect(exclusions.isExcluded('src/keep.tmp')).toBe(false);
    expect(exclusions.isExcluded('src/a.tmp')).toBe(true);
    expect(exclusions.isExcluded('src/huge', true)).toBe(true);
  });

  it('are never synced themselves', () => {
    const exclusions = new Exclusions([], ['!*']);
    expect(exclusions.isExcluded('.altoignore.local')).toBe(true);
    expect(exclusions.isExcluded('nested/.altoignore.local')).toBe(true);
  });
});
