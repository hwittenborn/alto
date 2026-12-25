// Puts each release's notes in Alto's MetaInfo file too, for software centers to show.
import type { ChangelogSection, ConventionalCommit } from 'release-please';
import type { CandidateReleasePullRequest } from 'release-please/build/src/manifest.js';
import { ManifestPlugin } from 'release-please/build/src/plugin.js';
import { create } from 'xmlbuilder2';

const METAINFO = 'apps/desktop/assets/linux/com.hunterwittenborn.Alto.metainfo.xml';

/** Changes to these aren't changes to the app. */
const SKIPPED_SCOPES = ['snap', 'website'];

/** Each section's title, and its notes. */
type Sections = Map<string, string[]>;

/** A commit's message, without its pull request's number, and capitalized. */
function toNote({ bareMessage }: ConventionalCommit): string {
  const text = bareMessage.replace(/ \(#\d+\)$/, '').replaceAll('`', '');
  return text[0].toUpperCase() + text.slice(1);
}

/** The notes for each section, with the same commits and sections as the changelog. */
export function toSections(commits: ConventionalCommit[], changelogSections: ChangelogSection[]): Sections {
  const sections: Sections = new Map();
  for (const { type, section, hidden } of changelogSections) {
    const notes = commits
      .filter((commit) => commit.type === type && !SKIPPED_SCOPES.includes(commit.scope ?? ''))
      .filter((commit) => !hidden || commit.breaking)
      .map(toNote);
    if (notes.length) sections.set(section, [...(sections.get(section) ?? []), ...notes]);
  }
  return sections;
}

/** Adds a release to the MetaInfo file, before the others. */
export function addRelease(metainfo: string, version: string, date: string, sections: Sections): string {
  const document = create(metainfo);
  const releases = document.root().find(({ node }) => node.nodeName === 'releases');
  if (!releases) throw new Error(`${METAINFO} has no <releases>`);
  const release = releases.ele('release', { version, date });
  releases.node.insertBefore(release.node, releases.node.firstChild);
  if (sections.size) {
    const description = release.ele('description');
    for (const [section, notes] of sections) {
      description.ele('p').txt(section);
      const list = description.ele('ul');
      for (const note of notes.toSorted((a, b) => a.localeCompare(b))) list.ele('li').txt(note);
    }
  }
  return `${document.end({ prettyPrint: true })}\n`;
}

/** Adds the file to the release PR's commit, next to the changelog. */
export class MetainfoPlugin extends ManifestPlugin {
  private commits: ConventionalCommit[] = [];

  override processCommits(commits: ConventionalCommit[]): ConventionalCommit[] {
    this.commits = commits;
    return commits;
  }

  override async run(candidates: CandidateReleasePullRequest[]): Promise<CandidateReleasePullRequest[]> {
    const date = new Date().toISOString().slice(0, 10);
    for (const { path, pullRequest } of candidates) {
      const sections = toSections(this.commits, this.repositoryConfig[path].changelogSections ?? []);
      const updateContent = (metainfo?: string) => addRelease(metainfo ?? '', `${pullRequest.version}`, date, sections);
      pullRequest.updates.push({ path: METAINFO, createIfMissing: false, updater: { updateContent } });
    }
    return candidates;
  }
}
