import { chmodSync, existsSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { beforeEach, expect, it, vi } from 'vitest';
import { requestAutostart } from '../src/main/background-portal.ts';
import { isAutostartEnabled, renameAutostart } from '../src/main/preferences.ts';

vi.mock('electron', () => ({ app: {} }));
vi.mock('../src/main/background-portal.ts', () => ({ requestAutostart: vi.fn() }));

const ID = 'com.hunterwittenborn.Alto';
const ENTRY = `[Desktop Entry]\nX-Flatpak=${ID}\n`;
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
  writeFileSync(file, `${ENTRY}Hidden=true\n`);
  expect(await isAutostartEnabled()).toBe(false);
  expect(requestAutostart).not.toHaveBeenCalled();
});

it('shows autostart as off once a Flatpak may no longer run in the background', async () => {
  writeFileSync(file, ENTRY);
  expect(await isAutostartEnabled()).toBe(true);
  vi.mocked(requestAutostart).mockResolvedValue(false);
  expect(await isAutostartEnabled()).toBe(false);
  vi.mocked(requestAutostart).mockRejectedValue(new Error('no portal'));
  vi.spyOn(console, 'error').mockImplementationOnce(() => {});
  expect(await isAutostartEnabled()).toBe(true);
});

it("leaves other packages' autostart files alone in a Flatpak", async () => {
  const old = path.join(path.dirname(file), 'alto.desktop');
  writeFileSync(old, '[Desktop Entry]\n');
  renameAutostart();
  expect(existsSync(old)).toBe(true);
  writeFileSync(file, '[Desktop Entry]\n');
  expect(await isAutostartEnabled()).toBe(false);
  expect(requestAutostart).not.toHaveBeenCalled();
});

it("starts even if the autostart file can't be renamed", () => {
  vi.stubEnv('FLATPAK_ID', undefined);
  vi.stubEnv('XDG_CONFIG_HOME', path.dirname(path.dirname(file)));
  const error = vi.spyOn(console, 'error').mockImplementationOnce(() => {});
  const old = path.join(path.dirname(file), 'alto.desktop');
  writeFileSync(old, '[Desktop Entry]\n');
  chmodSync(path.dirname(file), 0o500);
  renameAutostart();
  expect(error).toHaveBeenCalledOnce();
  expect(existsSync(old)).toBe(true);
  chmodSync(path.dirname(file), 0o700);
  renameAutostart();
  expect(existsSync(old)).toBe(false);
  expect(existsSync(file)).toBe(true);
});
