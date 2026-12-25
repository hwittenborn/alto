#!/usr/bin/env node
// Build Alto's APK into apps/mobile/dist, the same way on a laptop and in CI.
// With --aab, it's the App Bundle that Google Play takes instead. Phones can't
// install one: Google Play makes APKs out of it.
//
// It needs a JDK 17 (JAVA_HOME) and the Android SDK (ANDROID_HOME, by default
// ~/Android/Sdk). It's signed with the key in ALTO_KEYSTORE,
// ALTO_KEYSTORE_PASSWORD, ALTO_KEY_ALIAS and ALTO_KEY_PASSWORD. Without them
// it gets the development key, which is only good for trying it out: Android
// won't update one to the other.
//
// With ALTO_SELF_UPDATE=1, Alto looks for new versions on GitHub and installs
// them. That takes a real key, and app stores don't allow it.
import { spawnSync } from 'node:child_process';
import { copyFileSync, existsSync, mkdirSync, readdirSync, readFileSync } from 'node:fs';
import { homedir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const app = join(dirname(fileURLToPath(import.meta.url)), '..');
const android = join(app, 'android');
const [bundle, gradleArgs] =
  process.argv[2] === '--aab' ? [true, process.argv.slice(3)] : [false, process.argv.slice(2)];
const { version } = JSON.parse(readFileSync(join(app, 'app.json'), 'utf8')).expo;

const env = { ...process.env, NODE_ENV: 'production', EXPO_NO_TELEMETRY: '1', CI: '1' };
env.ANDROID_HOME ??= join(homedir(), 'Android', 'Sdk');
if (!existsSync(env.ANDROID_HOME)) throw new Error(`There's no Android SDK in ${env.ANDROID_HOME}.`);

function run(command, args, cwd) {
  console.log(`> ${command} ${args.join(' ')}`);
  const { status, error } = spawnSync(command, args, { cwd, env, stdio: 'inherit' });
  if (error) throw error;
  if (status !== 0) process.exit(status ?? 1);
}

const signed = Boolean(env.ALTO_KEYSTORE);
if (signed) {
  const values = {
    'store.file': resolve(env.ALTO_KEYSTORE),
    'store.password': env.ALTO_KEYSTORE_PASSWORD,
    'key.alias': env.ALTO_KEY_ALIAS,
    'key.password': env.ALTO_KEY_PASSWORD ?? env.ALTO_KEYSTORE_PASSWORD,
  };
  for (const [name, value] of Object.entries(values)) {
    if (!value) throw new Error(`ALTO_KEYSTORE is set, but not everything that goes with it (${name}).`);
    // Through the environment, where other users of the computer can't read it.
    env[`ORG_GRADLE_PROJECT_android.injected.signing.${name}`] = value;
  }
}

if (env.ALTO_SELF_UPDATE === '1' && !signed) {
  throw new Error('ALTO_SELF_UPDATE needs ALTO_KEYSTORE: Android only installs updates signed with the same key.');
}

if (env.ALTO_SELF_UPDATE === '1' && bundle) {
  throw new Error("ALTO_SELF_UPDATE is only for APKs: Google Play doesn't allow apps that update themselves.");
}

/** The SHA-256 fingerprint of a certificate, as the first match of `pattern` in what `command` prints. */
function fingerprint(command, args, pattern) {
  const { stdout, stderr, error } = spawnSync(command, args, { env, encoding: 'utf8' });
  if (error) throw error;
  const found = pattern.exec(stdout)?.[1].replaceAll(':', '').toLowerCase();
  if (!found) throw new Error(`${command} didn't say which key it is: ${stderr || stdout}`);
  return found;
}

/** Fails unless `file` is signed with the key in ALTO_KEYSTORE. */
function checkSignature(file) {
  const keytool = env.JAVA_HOME ? join(env.JAVA_HOME, 'bin', 'keytool') : 'keytool';
  const list = ['-list', '-v', '-keystore', env.ALTO_KEYSTORE, '-alias', env.ALTO_KEY_ALIAS];
  const keytoolPrint = /SHA256:\s*([0-9A-F:]+)/;
  const expected = fingerprint(
    keytool,
    [...list, '-storepass:env', 'ALTO_KEYSTORE_PASSWORD', '-J-Duser.language=en'],
    keytoolPrint,
  );
  let actual;
  if (bundle) {
    // Bundles are signed like any other JAR, which apksigner doesn't read.
    actual = fingerprint(keytool, ['-printcert', '-jarfile', file, '-J-Duser.language=en'], keytoolPrint);
  } else {
    const tools = join(env.ANDROID_HOME, 'build-tools');
    const newest = readdirSync(tools).sort((a, b) => b.localeCompare(a, 'en', { numeric: true }))[0];
    actual = fingerprint(
      join(tools, newest, 'apksigner'),
      ['verify', '--print-certs', file],
      /certificate SHA-256 digest: ([0-9a-f]+)/,
    );
  }
  if (actual !== expected) throw new Error(`${file} isn't signed with the key in ALTO_KEYSTORE, but with ${actual}.`);
}

// Prebuild adds the updater's permissions to a project that's there already, but never takes them out.
const manifest = join(android, 'app/src/main/AndroidManifest.xml');
const stale =
  env.ALTO_SELF_UPDATE !== '1' &&
  existsSync(manifest) &&
  readFileSync(manifest, 'utf8').includes('REQUEST_INSTALL_PACKAGES');
run('npx', ['expo', 'prebuild', '--platform', 'android', '--no-install', ...(stale ? ['--clean'] : [])], app);
// With bash: the script's own sh may be dash, which drops variables with dots in their names, like those above.
run(
  'bash',
  [
    './gradlew',
    bundle ? ':app:bundleRelease' : ':app:assembleRelease',
    '--console=plain',
    '--build-cache',
    ...gradleArgs,
  ],
  android,
);

mkdirSync(join(app, 'dist'), { recursive: true });
const built = join(
  android,
  'app/build/outputs',
  bundle ? 'bundle/release/app-release.aab' : 'apk/release/app-release.apk',
);
if (signed) checkSignature(built);
const output = join(app, 'dist', bundle ? `Alto-${version}.aab` : `Alto-${version}-arm64.apk`);
copyFileSync(built, output);
console.log(`${output} (signed with ${signed ? 'your' : 'the development'} key)`);
