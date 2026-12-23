/**
 * Puts the rclone Alto runs on Android in android/src/main/jniLibs, for each
 * of the architectures given. These are rclone's own Android builds: the
 * Linux ones it releases can't look up host names on Android.
 *
 * rclone publishes no checksums for them, so they're pinned here. To update,
 * change these with the version in packages/node/src/rclone-install.ts, and
 * check that `go version -m` on the new files names the release's commit.
 */
import { createHash } from 'node:crypto';
import { mkdir, readFile, rename, writeFile } from 'node:fs/promises';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { gunzipSync } from 'node:zlib';

/** By Android's name for the architecture: rclone's, and the SHA-256 of the unpacked program. */
const BUILDS = {
  'arm64-v8a': ['armv8a', 'b4fd752f1926fbadf7a3a1e32210a42bbbdc2bd3ed46ad4eda306b90a6138281'],
  x86_64: ['x64', '1b26998f9e2cda02ceda955df79eb014e56cf2e84e84dc797d5ebd6b05cfef8a'],
};

const here = dirname(fileURLToPath(import.meta.url));
const pinned = await readFile(join(here, '../../../../packages/node/src/rclone-install.ts'), 'utf8');
const VERSION = /RCLONE_VERSION = '(.+?)'/.exec(pinned)[1];
const sha256 = (data) => createHash('sha256').update(data).digest('hex');

for (const abi of process.argv.slice(2)) {
  if (!BUILDS[abi]) throw new Error(`No rclone build is pinned for ${abi}.`);
  const [arch, expected] = BUILDS[abi];
  const target = join(here, 'android/src/main/jniLibs', abi, 'librclone.so');
  const installed = await readFile(target).catch(() => null);
  if (installed && sha256(installed) === expected) continue;

  const url = `https://beta.rclone.org/${VERSION}/testbuilds/rclone-android-21-${arch}.gz`;
  console.log(`Downloading ${url}`);
  const response = await fetch(url);
  if (!response.ok) throw new Error(`Downloading ${url} failed: ${response.status}`);
  const binary = gunzipSync(Buffer.from(await response.arrayBuffer()));
  if (sha256(binary) !== expected) throw new Error(`${url} isn't the file Alto expects (its checksum doesn't match).`);
  await mkdir(dirname(target), { recursive: true });
  await writeFile(`${target}.tmp`, binary);
  await rename(`${target}.tmp`, target);
}
