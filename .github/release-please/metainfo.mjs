// Puts each release's notes in Alto's MetaInfo file too, for software centers to show.
const METAINFO = 'apps/desktop/assets/linux/com.hunterwittenborn.Alto.metainfo.xml';

/** Changes to these aren't changes to the app. */
const SKIPPED_SCOPES = ['snap', 'website'];

/** What release-please ends an entry with, like ` ([#1](…)) ([abcdef0](…)), closes [#2](…)`. */
const REFERENCES = /(?:,? (?:closes )?\(?\[[^\]]+\]\([^)]*\)\)?)+$/;

const escape = (text) => text.replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;');

/** A MetaInfo `<release>` from a release's section of the changelog. */
export function toRelease(changelogEntry) {
  const heading = /^## \[(.+?)\]\(.*\) \((\d{4}-\d\d-\d\d)\)$/m.exec(changelogEntry);
  if (!heading) throw new Error('Could not find the version and date in the changelog entry');
  const description = changelogEntry
    .split(/^### /m)
    .slice(1)
    .flatMap((section) => {
      const [title, ...lines] = section.split('\n');
      const items = lines.flatMap((line) => {
        const [, scope, text] = /^[*-] (?:\*\*([^*]+):\*\* )?(.+)$/.exec(line) ?? [];
        if (!text || SKIPPED_SCOPES.includes(scope)) return [];
        const plain = text.replace(REFERENCES, '').replaceAll('`', '');
        return `          <li>${escape(plain[0].toUpperCase() + plain.slice(1))}</li>`;
      });
      return items.length ? [`        <p>${escape(title)}</p>`, '        <ul>', ...items, '        </ul>'] : [];
    });
  return [
    `    <release version="${heading[1]}" date="${heading[2]}">`,
    ...(description.length ? ['      <description>', ...description, '      </description>'] : []),
    '    </release>',
    '',
  ].join('\n');
}

/** A release-please plugin: adds the file to the release PR's commit, next to the changelog. */
export const metainfoPlugin = {
  preconfigure: async (strategies) => strategies,
  processCommits: (commits) => commits,
  run: async (candidates) => {
    for (const { pullRequest } of candidates) {
      const changelog = pullRequest.updates.find((update) => update.path === 'CHANGELOG.md');
      if (!changelog) throw new Error('The release PR has no changelog');
      const release = toRelease(changelog.updater.changelogEntry);
      const updateContent = (content) => {
        if (!content?.includes('  <releases>\n')) throw new Error(`${METAINFO} has no <releases>`);
        return content.replace('  <releases>\n', (start) => start + release);
      };
      pullRequest.updates.push({ path: METAINFO, createIfMissing: false, updater: { updateContent } });
    }
    return candidates;
  },
};
