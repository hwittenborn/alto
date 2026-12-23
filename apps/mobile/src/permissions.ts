import { useSyncExternalStore } from 'react';
import { AppState, PermissionsAndroid } from 'react-native';
import { native } from './native';

/** Calls `run` whenever the user comes back to Alto. Returns how to stop. */
export function onForeground(run: () => void): () => void {
  const subscription = AppState.addEventListener('change', (state) => state === 'active' && run());
  return () => subscription.remove();
}

export const useFilesAccess = () => useSyncExternalStore(onForeground, () => native.hasFilesAccess());
export const useBackgroundAccess = () => useSyncExternalStore(onForeground, () => native.isUnrestricted());

/** Android only asks the first time or two; after that it's up to its settings. */
export async function requestNotifications(): Promise<void> {
  await PermissionsAndroid.request('android.permission.POST_NOTIFICATIONS').catch(() => {});
}
