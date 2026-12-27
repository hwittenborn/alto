import { type NativeModule, requireNativeModule } from 'expo';

export interface Settings {
  mobileData: boolean;
  onlyCharging: boolean;
  startOnBoot: boolean;
}

type Events = {
  onFileChange(event: { watcher: number; path: string }): void;
  onConditionsChange(): void;
  /** From 0 to 1. */
  onUpdateProgress(event: { progress: number }): void;
};

/** Alto's own Android module (modules/alto-android). */
declare class AltoAndroid extends NativeModule<Events> {
  readonly homeDir: string;
  readonly deviceName: string;

  startRclone(): { url: string; user: string; password: string };

  stat(path: string): Promise<{ isDir: boolean } | null>;
  readTextFile(path: string): Promise<string | null>;
  writeTextFile(path: string, content: string): Promise<void>;
  /** The newest `client_secret_*.json` in Downloads, if it's from after `since` (in ms). */
  readGoogleClientFile(since: number): Promise<string | null>;
  watch(path: string): number;
  unwatch(watcher: number): void;

  /** What syncing waits for ("Waiting for Wi-Fi"), if anything. */
  getWaitingFor(): string | null;
  getSettings(): Settings;
  setSetting(name: keyof Settings, value: boolean): void;
  /** Whether the background service runs now, and whether it comes back by itself. */
  setService(run: boolean, keep: boolean): void;
  /** What its notification says. `progress`: how far along, out of 1000, or null without a progress bar. */
  setStatus(text: string, progress: number | null): void;

  showNotice(
    id: string,
    channel: 'conflicts' | 'deletions' | 'sign-in',
    title: string,
    body: string,
    url: string,
  ): void;
  cancelNotice(id: string): void;

  openSignIn(url: string): void;
  /** Close the browser tab that `openSignIn` opened on top of Alto. */
  returnToAlto(): void;

  canInstallUpdates(): boolean;
  /** Android's screen for letting Alto install apps, which updating itself counts as. */
  requestInstallUpdates(): void;
  /** Resolves only if it wasn't installed: with why, or null if the user said no. */
  installUpdate(url: string): Promise<string | null>;
  /** Show Android's question about installing the update again, if it was closed without an answer. */
  askToInstall(): void;

  hasFilesAccess(): boolean;
  /** Alto comes back by itself once it's allowed. */
  requestFilesAccess(): void;
  isUnrestricted(): boolean;
  requestUnrestricted(): void;
}

export const native = requireNativeModule<AltoAndroid>('Alto');
