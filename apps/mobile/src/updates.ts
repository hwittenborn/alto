/**
 * Newer versions of Alto, from its releases on GitHub. Only builds made with
 * ALTO_SELF_UPDATE=1 look for them (app.config.ts): app stores update what
 * they install themselves.
 */
import Constants from 'expo-constants';
import { useEffect } from 'react';
import { create } from 'zustand';
import { native } from './native';
import { onForeground } from './permissions';
import { isNewer } from './version';

const LATEST = 'https://api.github.com/repos/hwittenborn/alto/releases/latest';
const APK = /-arm64\.apk$/;
/** Between looking for a new version, while Alto keeps running. */
const CHECK_INTERVAL = 24 * 60 * 60_000;
let lastCheck = 0;

export const version = Constants.expoConfig?.version ?? '';
export const canUpdate = Constants.expoConfig?.extra?.selfUpdate === true;

interface Update {
  version: string;
  url: string;
  /** In bytes. */
  size: number;
}

interface Updates {
  /** The newer version there is, if any. */
  update: Update | null;
  checking: boolean;
  /** The download's, from 0 to 1. Stays at 1 while it's installed. */
  progress: number | null;
  error: string | null;
}

export const useUpdates = create<Updates>(() => ({ update: null, checking: false, progress: null, error: null }));

export const progressText = (progress: number) => (progress < 1 ? 'Downloading' : 'Installing');

interface Release {
  tag_name: string;
  assets: { name: string; browser_download_url: string; size: number }[];
}

async function latest(): Promise<Update | null> {
  const response = await fetch(LATEST, { headers: { Accept: 'application/vnd.github+json' } });
  if (!response.ok) throw new Error(`GitHub answered with an error (${response.status}).`);
  const release = (await response.json()) as Release;
  const newest = release.tag_name.replace(/^v/, '');
  // A release's APK is attached a while after it's made.
  const apk = release.assets.find((asset) => APK.test(asset.name));
  if (!apk || !isNewer(newest, version)) return null;
  return { version: newest, url: apk.browser_download_url, size: apk.size };
}

export async function checkForUpdate(): Promise<void> {
  const { checking, progress } = useUpdates.getState();
  if (!canUpdate || checking || progress !== null) return;
  useUpdates.setState({ checking: true, error: null });
  try {
    useUpdates.setState({ update: await latest() });
    lastCheck = Date.now();
  } catch (err) {
    useUpdates.setState({ error: `Unable to look for updates. ${(err as Error).message}` });
  } finally {
    useUpdates.setState({ checking: false });
  }
}

export async function installUpdate(): Promise<void> {
  const { update, progress } = useUpdates.getState();
  if (progress === 1) native.askToInstall();
  if (!update || progress !== null) return;
  if (!native.canInstallUpdates()) {
    native.requestInstallUpdates();
    // Android comes back here once it's allowed, so carry on then.
    const stop = onForeground(() => {
      stop();
      if (native.canInstallUpdates()) void installUpdate();
    });
    return;
  }
  useUpdates.setState({ progress: 0, error: null });
  const listener = native.addListener('onUpdateProgress', (event) => useUpdates.setState({ progress: event.progress }));
  try {
    // Once it's installed, Android closes Alto. This only comes back if it wasn't.
    const error = await native.installUpdate(update.url);
    if (error !== null) throw new Error(error);
  } catch (err) {
    useUpdates.setState({ error: `Unable to update. ${(err as Error).message}` });
  } finally {
    listener.remove();
    useUpdates.setState({ progress: null });
  }
}

/** Look for a new version when Alto starts, and once a day when it's opened after that. */
export function useUpdateCheck(): void {
  useEffect(() => {
    if (!canUpdate) return;
    const check = () => {
      // Also when the clock was set back.
      if (Math.abs(Date.now() - lastCheck) >= CHECK_INTERVAL) void checkForUpdate();
    };
    check();
    return onForeground(check);
  }, []);
}
