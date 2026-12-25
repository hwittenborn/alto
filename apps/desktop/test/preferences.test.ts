import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { beforeEach, expect, it, vi } from 'vitest';
import { requestAutostart } from '../src/main/background-portal.ts';
import { isAutostartEnabled } from '../src/main/preferences.ts';

vi.mock('electron', () => ({ app: {} }));
vi.mock('../src/main/background-portal.ts', () => ({ requestAutostart: vi.fn() }));

const ID = 'com.hunterwittenborn.Alto';
let file: string;

beforeEach(() => {
  const config = mkdtempSync(path.join(tmpdir(), 'alto-'));
  file = path.join(config, 'autostart', `${ID}.desktop`);
  mkdirSync(path.dirname(file));
  vi.stubEnv('FLATPAK_ID', ID);
  vi.stubEnv('HOST_XDG_CONFIG_HOME', config);
  vi.mocked(requestAutostart).mockReset().mockResolvedValue(true);
  return () => {
    vi.unstubAllEnvs();
    rmSync(config, { recursive: true });
  };
});

it("doesn't turn autostart back on in a Flatpak after it was turned off elsewhere", async () => {
  expect(await isAutostartEnabled()).toBe(false);
  writeFileSync(file, '[Desktop Entry]\nHidden=true\n');
  expect(await isAutostartEnabled()).toBe(false);
  expect(requestAutostart).not.toHaveBeenCalled();
});

it('shows autostart as off once a Flatpak may no longer run in the background', async () => {
  writeFileSync(file, '[Desktop Entry]\n');
  expect(await isAutostartEnabled()).toBe(true);
  vi.mocked(requestAutostart).mockResolvedValue(false);
  expect(await isAutostartEnabled()).toBe(false);
  vi.mocked(requestAutostart).mockRejectedValue(new Error('no portal'));
  vi.spyOn(console, 'error').mockImplementationOnce(() => {});
  expect(await isAutostartEnabled()).toBe(true);
});
