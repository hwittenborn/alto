import { isLanguagePreference, type LanguagePreference } from '@alto/core';
import { app } from 'electron';
import { mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { homedir } from 'node:os';
import path from 'node:path';
import { assetPath, configDir } from './paths';

export interface Preferences {
  /** The "still running in the background" notice was shown once. */
  backgroundNoticeShown: boolean;
  /** UI language preference ('system' detects the OS language, falling back to 'en'). */
  language: LanguagePreference;
  /** Maximum number of folders syncing concurrently (1–4). */
  folderConcurrency: number;
  /** Maximum number of parallel file transfers per folder (1–12). */
  transferConcurrency: number;
}

export function clampFolderConcurrency(value: unknown): number {
  const num = typeof value === 'number' ? value : Number(value);
  if (!Number.isFinite(num)) return 2;
  return Math.max(1, Math.min(4, Math.round(num)));
}

export function clampTransferConcurrency(value: unknown): number {
  const num = typeof value === 'number' ? value : Number(value);
  if (!Number.isFinite(num)) return 6;
  return Math.max(1, Math.min(12, Math.round(num)));
}

const file = () => path.join(configDir(), 'preferences.json');

export function loadPreferences(): Preferences {
  try {
    const parsed = JSON.parse(readFileSync(file(), 'utf8')) as Partial<Preferences>;
    return {
      backgroundNoticeShown: Boolean(parsed.backgroundNoticeShown),
      language: isLanguagePreference(parsed.language) ? parsed.language : 'system',
      folderConcurrency: clampFolderConcurrency(parsed.folderConcurrency),
      transferConcurrency: clampTransferConcurrency(parsed.transferConcurrency),
    };
  } catch {
    return { backgroundNoticeShown: false, language: 'system', folderConcurrency: 2, transferConcurrency: 6 };
  }
}

export function savePreferences(prefs: Preferences): void {
  mkdirSync(configDir(), { recursive: true });
  writeFileSync(file(), JSON.stringify(prefs, null, 2));
}

// Same name as the launcher the deb/rpm packages install (package.json `desktopName`).
const AUTOSTART_FILE = 'alto.desktop';

function autostartPath(): string {
  const base = process.env.XDG_CONFIG_HOME ?? path.join(homedir(), '.config');
  return path.join(base, 'autostart', AUTOSTART_FILE);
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
