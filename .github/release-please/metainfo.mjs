// Puts each release's notes in Alto's MetaInfo file too, for software centers to show.
import { create } from 'xmlbuilder2';

const METAINFO = 'apps/desktop/assets/linux/com.hunterwittenborn.Alto.metainfo.xml';

/** Changes to these aren't changes to the app. */
const SKIPPED_SCOPES = ['snap', 'website'];

/** A commit's message, without its pull request's number, and capitalized. */
function toNote({ bareMessage }) {
  const text = bareMessage.replace(/ \(#\d+\)$/, '').replaceAll('`', '');
  return text[0].toUpperCase() + text.slice(1);
}

/** The notes for each section, with the same commits and sections as the changelog. */
function toSections(commits, changelogSections) {
  const sections = {};
  for (const { type, section, hidden } of changelogSections) {
    const notes = commits
      .filter((commit) => commit.type === type && !SKIPPED_SCOPES.includes(commit.scope))
      .filter((commit) => !hidden || commit.breaking)
      .map(toNote);
    if (notes.length) sections[section] = [...(sections[section] ?? []), ...notes];
  }
  return sections;
}

/** Adds a release to the MetaInfo file, before the others. */
function addRelease(metainfo, version, sections) {
  const document = create(metainfo);
  const releases = document.root().find(({ node }) => node.nodeName === 'releases');
  const release = releases.ele('release', { version, date: new Date().toISOString().slice(0, 10) });
  releases.node.insertBefore(release.node, releases.node.firstChild);
  if (Object.keys(sections).length) {
    const description = release.ele('description');
    for (const [section, notes] of Object.entries(sections)) {
      description.ele('p').txt(section);
      const list = description.ele('ul');
      for (const note of notes.sort((a, b) => a.localeCompare(b))) list.ele('li').txt(note);
    }
  }
  return `${document.end({ prettyPrint: true })}\n`;
}

/** A release-please plugin: adds the file to the release PR's commit, next to the changelog. */
export function metainfoPlugin(changelogSections) {
  let commits = [];
  return {
    preconfigure: async (strategies) => strategies,
    processCommits: (all) => (commits = all),
    run: async (candidates) => {
      for (const { pullRequest } of candidates) {
        const sections = toSections(commits, changelogSections);
        const updateContent = (metainfo) => addRelease(metainfo, `${pullRequest.version}`, sections);
        pullRequest.updates.push({ path: METAINFO, createIfMissing: false, updater: { updateContent } });
      }
      return candidates;
    },
  };
}
