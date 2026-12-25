// What googleapis/release-please-action does, with our plugin: keeps the release PR up to date, and creates the tag and
// GitHub release once it's merged. `--dry-run` shows the PR it would make, and changes nothing.
import { appendFileSync } from 'node:fs';
import { GitHub, Manifest } from 'release-please';
import { metainfoPlugin } from './metainfo.mjs';

const [owner, repo] = process.env.GITHUB_REPOSITORY.split('/');
const github = await GitHub.create({ owner, repo, token: process.env.GITHUB_TOKEN });

async function load() {
  const manifest = await Manifest.fromManifest(github, github.repository.defaultBranch);
  manifest.plugins.push(metainfoPlugin(manifest.repositoryConfig['.'].changelogSections));
  return manifest;
}

if (process.argv.includes('--dry-run')) {
  for (const { title, updates } of await (await load()).buildPullRequests()) {
    console.log(`${title}\n${updates.map(({ path }) => `  ${path}`).join('\n')}`);
  }
} else {
  const [release] = (await (await load()).createReleases()).filter(Boolean);
  if (release) appendFileSync(process.env.GITHUB_OUTPUT, `release_created=true\ntag_name=${release.tagName}\n`);
  // Loaded again, as creating a release changes what's next.
  await (await load()).createPullRequests();
}
