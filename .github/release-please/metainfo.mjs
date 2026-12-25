// Puts each release's notes in Alto's MetaInfo file too, for software centers to show.
const METAINFO = 'apps/desktop/assets/linux/com.hunterwittenborn.Alto.metainfo.xml';

/** Changes to these aren't changes to the app. */
const SKIPPED_SCOPES = ['snap', 'website'];

function escapeXml(text) {
  return text.replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;');
}

/** A commit's message as an item: without its pull request's number, and capitalized. */
function toItem({ bareMessage }) {
  const text = bareMessage.replace(/ \(#\d+\)$/, '').replaceAll('`', '');
  return escapeXml(text[0].toUpperCase() + text.slice(1));
}

/** A MetaInfo `<release>`, with the same commits and sections as the changelog. */
function toRelease(version, commits, changelogSections) {
  const sections = new Map();
  for (const { type, section, hidden } of changelogSections) {
    const items = commits
      .filter((commit) => commit.type === type && !SKIPPED_SCOPES.includes(commit.scope))
      .filter((commit) => !hidden || commit.breaking)
      .map(toItem);
    if (items.length) sections.set(section, [...(sections.get(section) ?? []), ...items]);
  }
  const description = [...sections].flatMap(([section, items]) => [
    `        <p>${escapeXml(section)}</p>`,
    '        <ul>',
    ...items.sort((a, b) => a.localeCompare(b)).map((item) => `          <li>${item}</li>`),
    '        </ul>',
  ]);
  return [
    `    <release version="${version}" date="${new Date().toISOString().slice(0, 10)}">`,
    ...(description.length ? ['      <description>', ...description, '      </description>'] : []),
    '    </release>',
    '',
  ].join('\n');
}

/** A release-please plugin: adds the file to the release PR's commit, next to the changelog. */
export function metainfoPlugin(changelogSections) {
  let commits = [];
  return {
    preconfigure: async (strategies) => strategies,
    processCommits: (all) => (commits = all),
    run: async (candidates) => {
      for (const { pullRequest } of candidates) {
        const release = toRelease(pullRequest.version, commits, changelogSections);
        const updateContent = (content) => {
          if (!content?.includes('  <releases>\n')) throw new Error(`${METAINFO} has no <releases>`);
          return content.replace('  <releases>\n', (start) => start + release);
        };
        pullRequest.updates.push({ path: METAINFO, createIfMissing: false, updater: { updateContent } });
      }
      return candidates;
    },
  };
}
