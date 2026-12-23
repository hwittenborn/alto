import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { expect, test } from 'vitest';
import { RETURN_URL, SIGN_IN_PAGE } from '../../../apps/mobile/src/sign-in-page.ts';
import { NodeLocalFs, RcloneDaemon } from '../../node/src/index.ts';
import { Alto, MemoryStorage } from '../src/index.ts';
import { RCLONE } from './harness.ts';

test('rclone shows our page after signing in, and does not keep it', async () => {
  const dir = mkdtempSync(join(tmpdir(), 'alto-it-'));
  const configPath = join(dir, 'rclone.conf');
  const daemon = await RcloneDaemon.start({
    binary: RCLONE,
    configPath,
    cacheDir: join(dir, 'cache'),
    logFile: join(dir, 'rclone.log'),
  });
  let page = '';
  let saved = '';
  const alto = new Alto({
    rclone: daemon.client,
    storage: new MemoryStorage(),
    platform: {
      localFs: new NodeLocalFs({ homeDir: dir, watch: false }),
      hostName: 'phone',
      signInPage: SIGN_IN_PAGE,
      // In place of a browser: Dropbox sends it back like this when the user says no.
      openAuthUrl: async (url) => {
        saved = readFileSync(configPath, 'utf8');
        const back = new URL('/', url);
        back.searchParams.set('state', new URL(url).searchParams.get('state')!);
        back.searchParams.set('error', 'access_denied');
        page = await (await fetch(back)).text();
      },
    },
  });
  try {
    await alto.setHeld('Synced by hand');
    await alto.start();
    const result = await alto.createRemote({ provider: 'dropbox', name: 'Dropbox', values: {} });
    expect(result.ok).toBe(false);
    expect(page).toContain(`<a href="${RETURN_URL}">Return to Alto</a>`);
    expect(page).toContain('Sign-in didn’t finish');
    expect(page).toContain('color: #ffffff');
    expect(page).not.toMatch(/ZgotmplZ|\{\{/);
    expect(saved).toContain('[Dropbox]');
    expect(saved).not.toContain('template');
  } finally {
    await alto.stop();
    await daemon.stop();
    rmSync(dir, { recursive: true, force: true });
  }
});
