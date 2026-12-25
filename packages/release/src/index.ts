// What googleapis/release-please-action does, with our plugin: keeps the release PR up to date, and creates the tag and
// GitHub release once it's merged. `--dry-run` shows the PR it would make, and changes nothing.
import { appendFileSync } from 'node:fs';
import { GitHub, Manifest } from 'release-please';
import { MetainfoPlugin } from './metainfo.ts';

const { GITHUB_REPOSITORY, GITHUB_TOKEN, GITHUB_OUTPUT } = process.env;
if (!GITHUB_REPOSITORY || !GITHUB_TOKEN) throw new Error('GITHUB_REPOSITORY and GITHUB_TOKEN have to be set');
const [owner, repo] = GITHUB_REPOSITORY.split('/');
const github = await GitHub.create({ owner, repo, token: GITHUB_TOKEN });
const { defaultBranch } = github.repository;

async function load() {
  const manifest = await Manifest.fromManifest(github, defaultBranch);
  manifest.plugins.push(new MetainfoPlugin(github, defaultBranch, manifest.repositoryConfig));
  return manifest;
}

if (process.argv.includes('--dry-run')) {
  for (const { title, updates } of await (await load()).buildPullRequests()) {
    console.log(`${title}\n${updates.map(({ path }) => `  ${path}`).join('\n')}`);
  }
} else {
  const [release] = (await (await load()).createReleases()).filter((created) => created !== undefined);
  if (release && GITHUB_OUTPUT) {
    appendFileSync(GITHUB_OUTPUT, `release_created=true\ntag_name=${release.tagName}\n`);
  }
  // Loaded again, as creating a release changes what's next.
  await (await load()).createPullRequests();
}
