import { app } from 'electron';
import { existsSync, mkdirSync, readFileSync, renameSync, rmSync, writeFileSync } from 'node:fs';
import { homedir } from 'node:os';
import path from 'node:path';
import { requestAutostart } from './background-portal';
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
  const flatpakId = process.env.FLATPAK_ID;
  if (flatpakId) {
    // `XDG_CONFIG_HOME` is the Flatpak's own folder. The portal writes to the desktop's.
    const base = process.env.HOST_XDG_CONFIG_HOME ?? path.join(homedir(), '.config');
    return path.join(base, 'autostart', `${flatpakId}.desktop`);
  }
  const base = process.env.XDG_CONFIG_HOME ?? path.join(homedir(), '.config');
  return path.join(base, 'autostart', AUTOSTART_FILE);
}

/** Moves the file from its name in version 0.13 and earlier. */
export function renameAutostart(): void {
  // Flatpaks came later, so there it's another package's file.
  if (process.env.FLATPAK_ID) return;
  const old = path.join(path.dirname(autostartPath()), OLD_AUTOSTART_FILE);
  if (!existsSync(old)) return;
  try {
    renameSync(old, autostartPath());
  } catch (error) {
    console.error('Could not rename the autostart file:', error);
  }
}

function hasAutostartFile(): boolean {
  try {
    const entry = readFileSync(autostartPath(), 'utf8');
    // Other packages use the same name.
    if (process.env.FLATPAK_ID && !/^X-Flatpak=/m.test(entry)) return false;
    // Some desktops turn an entry off with these instead of deleting it.
    return !/^(Hidden=true|X-GNOME-Autostart-enabled=false)\s*$/m.test(entry);
  } catch {
    return false;
  }
}

/** Whether Alto starts in the background at login. */
export async function isAutostartEnabled(): Promise<boolean> {
  if (!hasAutostartFile()) return false;
  // The file stays when a Flatpak loses its permission to run in the background, but asking again gets refused.
  return process.env.FLATPAK_ID ? setAutostart(true) : true;
}

/** Start Alto in the background at login, or stop doing so. Resolves with whether it will. */
export async function setAutostart(enabled: boolean): Promise<boolean> {
  if (!process.env.FLATPAK_ID) return writeAutostart(enabled);
  // A Flatpak can't write to the autostart folder: it has to ask the desktop.
  try {
    console.log(`Asking the desktop to ${enabled ? 'start' : 'stop starting'} Alto at login`);
    return await requestAutostart(enabled);
  } catch (error) {
    console.error('Could not ask the desktop to start Alto at login:', error);
    return hasAutostartFile();
  }
}

/** XDG autostart. */
function writeAutostart(enabled: boolean): boolean {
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
