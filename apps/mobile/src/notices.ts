import { type AltoState, AttentionTracker, rcloneErrorKind } from '@alto/core';
import { native } from './native';

/** Shows Android notifications for what needs the user, and takes them back once it's settled. */
export function createNotices(): (state: AltoState) => void {
  const attention = new AttentionTracker();
  const folders = new Set<string>();
  const accounts = new Set<string>();
  const setups = new Set<string>();

  return (state) => {
    for (const { folderId, kind, title, body } of attention.update(state)) {
      native.showNotice(`folder:${folderId}`, kind, title, body, `alto:///folder/${folderId}`);
      folders.add(folderId);
    }
    for (const id of folders) {
      if (state.folders.find((f) => f.id === id)?.runtime.issues.some((issue) => issue.kind !== 'error')) continue;
      native.cancelNotice(`folder:${id}`);
      folders.delete(id);
    }

    for (const { remote, runtime } of state.folders) {
      if (accounts.has(remote) || runtime.phase !== 'error') continue;
      if (rcloneErrorKind(runtime.message ?? '') !== 'auth') continue;
      const url = `alto:///remote/${encodeURIComponent(remote)}`;
      const body = 'Its folders aren’t being synced. The account may need to be added again.';
      native.showNotice(`account:${remote}`, 'sign-in', `Unable to sign in to ${remote}`, body, url);
      accounts.add(remote);
    }
    for (const remote of accounts) {
      // While it checks again there's nothing to tell yet.
      const mine = state.folders.filter((f) => f.remote === remote);
      if (!mine.every((f) => f.runtime.phase === 'idle' || f.runtime.phase === 'paused')) continue;
      native.cancelNotice(`account:${remote}`);
      accounts.delete(remote);
    }

    const waiting = state.remotes.filter((r) => r.needsGoogleProject).map((r) => r.name);
    for (const remote of waiting) {
      // Without folders, it's asked for when adding one.
      if (setups.has(remote) || !state.folders.some((f) => f.remote === remote)) continue;
      const url = `alto:///google-setup?remote=${encodeURIComponent(remote)}`;
      const body = 'Its folders aren’t being synced until it’s done.';
      native.showNotice(`setup:${remote}`, 'sign-in', `${remote} needs a one-time setup`, body, url);
      setups.add(remote);
    }
    for (const remote of setups) {
      if (waiting.includes(remote)) continue;
      native.cancelNotice(`setup:${remote}`);
      setups.delete(remote);
    }
  };
}
