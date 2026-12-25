import { app } from 'electron';
import { existsSync, mkdirSync, readFileSync, renameSync, rmSync, writeFileSync } from 'node:fs';
import { homedir } from 'node:os';
import path from 'node:path';
import { assetPath, configDir } from './paths';

interface Preferences {
  /** The "still running in the background" notice was shown once. */
  backgroundNoticeShown: boolean;
  /** The notice about the ARM64 build being in beta was closed. */
  arm64NoticeShown: boolean;
}

const DEFAULTS: Preferences = { backgroundNoticeShown: false, arm64NoticeShown: false };

const file = () => path.join(configDir(), 'preferences.json');

export function loadPreferences(): Preferences {
  try {
    return { ...DEFAULTS, ...JSON.parse(readFileSync(file(), 'utf8')) };
  } catch {
    return DEFAULTS;
  }
}

export function savePreferences(prefs: Preferences): void {
  mkdirSync(configDir(), { recursive: true });
  writeFileSync(file(), JSON.stringify(prefs, null, 2));
}

const OLD_AUTOSTART_FILE = 'alto.desktop';
// Same name as the launcher (package.json `desktopName`). The snap keeps the old one: snapd only starts the name in
// snap/snapcraft.yaml, so with a new one, Alto wouldn't start at login until it's been opened to rename the file.
const AUTOSTART_FILE = process.env.SNAP ? OLD_AUTOSTART_FILE : 'com.hunterwittenborn.Alto.desktop';

function autostartPath(): string {
  const base = process.env.XDG_CONFIG_HOME ?? path.join(homedir(), '.config');
  return path.join(base, 'autostart', AUTOSTART_FILE);
}

/** Moves the file from its name in version 0.13 and earlier. */
export function renameAutostart(): void {
  const old = path.join(path.dirname(autostartPath()), OLD_AUTOSTART_FILE);
  if (existsSync(old)) renameSync(old, autostartPath());
}

export function isAutostartEnabled(): boolean {
  try {
    readFileSync(autostartPath());
    return true;
  } catch {
    return false;
  }
}

/** Start Alto in the background at login (XDG autostart). */
export function setAutostart(enabled: boolean): boolean {
  const target = autostartPath();
  if (!enabled) {
    rmSync(target, { force: true });
    return false;
  }
  // AppImages must be relaunched through the AppImage, not the extracted binary.
  const exec = process.env.APPIMAGE ?? process.execPath;
  const args = app.isPackaged ? '' : ` "${app.getAppPath()}"`;
  const entry = [
    '[Desktop Entry]',
    'Type=Application',
    'Name=Alto',
    'Comment=Keep your files in sync with the cloud',
    `Exec="${exec}"${args} --background`,
    `Icon=${assetPath('icons', 'hicolor', '256x256', 'com.hunterwittenborn.Alto.png')}`,
    'Terminal=false',
    'X-GNOME-Autostart-enabled=true',
    '',
  ].join('\n');
  mkdirSync(path.dirname(target), { recursive: true });
  writeFileSync(target, entry);
  return true;
}
