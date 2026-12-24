/** The state behind forms and dialogs, so each app only has to draw them. */
import {
  type ActionError,
  type ActionResult,
  type ConflictChoice,
  type ConflictResolution,
  getProvider,
  type HistoryEntry,
  type HistoryFilter,
  type ProviderField,
  type ProviderFieldId,
  type ProviderId,
  type ProviderValues,
  signsInWithBrowser,
  type SyncIssue,
  uniqueName,
  validateLoginForm,
} from '@alto/core';
import { useCallback, useEffect, useReducer, useState } from 'react';
import { useAlto, useAltoState } from './index.tsx';

/** The current time, updated every 30 seconds: for relative times like "2 minutes ago". */
export function useNow(): number {
  const [now, setNow] = useState(Date.now);
  useEffect(() => {
    const timer = setInterval(() => setNow(Date.now()), 30_000);
    return () => clearInterval(timer);
  }, []);
  return now;
}

/**
 * What `load` finds (null until then), and a way to look again. It's looked up
 * anew whenever `load` changes, so wrap it in `useCallback`.
 */
export function useLoaded<T>(load: () => Promise<T>): [T | null, () => void] {
  const [loaded, setLoaded] = useState<{ load: typeof load; value: T } | null>(null);
  const [version, reload] = useReducer((v: number) => v + 1, 0);
  useEffect(() => {
    let left = false;
    void load().then((value) => !left && setLoaded({ load, value }));
    return () => {
      left = true;
    };
  }, [load, version]);
  return [loaded?.load === load ? loaded.value : null, reload];
}

/** Runs something that can fail, one at a time. `run` resolves to whether it worked. */
export function useAction<Args extends unknown[], T>(
  action: (...args: Args) => Promise<ActionResult<T>>,
  onDone: (value: T, ...args: Args) => void,
) {
  const [busy, setBusy] = useState(false);
  const [failure, setFailure] = useState<ActionError | null>(null);
  const run = async (...args: Args): Promise<boolean> => {
    if (busy) return false;
    setBusy(true);
    const result = await action(...args).finally(() => setBusy(false));
    if (result.ok) onDone(result.value, ...args);
    else if (result.error.code !== 'cancelled') setFailure(result.error);
    return result.ok;
  };
  return { run, busy, failure, clearFailure: () => setFailure(null) };
}

/** Signing in to an account. Leaving the form cancels a login that's still going. */
export function useLoginForm(first: ProviderId, onDone: (name: string) => void) {
  const alto = useAlto();
  const blank = (id: ProviderId) => {
    const { label, fields } = getProvider(id);
    // As the form opens: the account it adds mustn't count against its own name.
    const taken = alto.store.getState().remotes.map((r) => r.name);
    const values: ProviderValues = Object.fromEntries(fields.map((f) => [f.id, f.defaultValue ?? '']));
    return { id, taken, name: uniqueName(label, taken), values };
  };
  const [form, setForm] = useState(() => blank(first));
  const { id, taken, values } = form;
  const name = form.name.trim();
  const provider = getProvider(id);
  const { valid, errors } = validateLoginForm(id, name, values, taken);

  const cancel = () => void alto.cancelLogin();
  useEffect(() => cancel, []);
  const login = useAction(
    () => alto.createRemote({ provider: id, name, values }),
    (added) => onDone(added.name),
  );

  // A custom OAuth client's only problem is a missing half, which isn't the
  // filled-in half's fault: it's not flagged on either field.
  const isClient = (f: ProviderField) => f.id === 'clientId' || f.id === 'clientSecret';
  return {
    provider,
    name: form.name,
    values,
    /** Whether it signs in on the provider's own page. */
    browser: signsInWithBrowser(id, values),
    /** Partners of Jottacloud sign in on their own page, under their own name. */
    signInTo:
      provider.fields.find((f) => f.id === 'service')?.options?.find((o) => o.value === values.service)?.label ??
      provider.label,
    /** Its progress, while it's going. */
    login: useAltoState((s) => s.logins.find((l) => l.name === name) ?? null),
    valid,
    /** Fields aren't flagged until they're filled in. */
    nameError: form.name === '' ? undefined : errors.name,
    fieldError: (f: ProviderField) => (values[f.id] && !isClient(f) ? errors[f.id] : undefined),
    clientError: provider.fields
      .filter(isClient)
      .map((f) => errors[f.id])
      .find(Boolean),
    advancedHelp:
      provider.advancedHelp ??
      (provider.oauth && {
        title: 'Custom Client',
        description: 'Use your own OAuth client instead of Alto’s.',
        url: provider.oauth.customClientHelpUrl,
        linkLabel: 'Learn how to make one',
      }),
    /** Start over with another provider. */
    open: (next: ProviderId) => setForm(blank(next)),
    setName: (text: string) => setForm((f) => ({ ...f, name: text })),
    setValue: (field: ProviderFieldId, value: string) =>
      setForm((f) => ({ ...f, values: { ...f.values, [field]: value } })),
    submit: async () => valid && login.run(),
    cancel,
    busy: login.busy,
    failure: login.failure,
    clearFailure: login.clearFailure,
  };
}

/** A folder's exclusions: null until they're read, and none if they can't be. */
export function useExclusions(folderId: string) {
  const alto = useAlto();
  const load = useCallback(() => alto.getExclusions(folderId).catch((): string[] => []), [alto, folderId]);
  const [patterns, reload] = useLoaded(load);
  /** Swap `old` for `pattern`. Without `old` it's added, and without `pattern` `old` is removed. */
  const change = async (old: string | null, pattern: string | null) => {
    // Read again: other devices change this file too.
    const next = await alto.getExclusions(folderId);
    const at = old === null ? -1 : next.indexOf(old);
    next.splice(at < 0 ? next.length : at, at < 0 ? 0 : 1, ...(pattern === null ? [] : [pattern]));
    await alto.setExclusions(folderId, next);
    reload();
  };
  return { patterns, change };
}

/** Entries loaded at a time. */
const HISTORY_PAGE = 100;

/** What was synced, newest first, kept up to date: of one folder or all of them. Null until it's read. */
export function useHistory(folderId: string | undefined, filter: HistoryFilter | undefined, search: string) {
  const alto = useAlto();
  const version = useAltoState((s) => s.history);
  const [list, setList] = useState<{ query: string; entries: HistoryEntry[]; more: boolean } | null>(null);
  const [failure, setFailure] = useState<string | null>(null);
  const query = JSON.stringify([folderId, filter, search]);
  const load = (before?: number) => alto.getHistory({ folderId, filter, search, before, limit: HISTORY_PAGE });

  useEffect(() => {
    let left = false;
    load().then(
      (newest) => {
        if (left) return;
        setFailure(null);
        setList((current) => {
          // Keep the older entries that were loaded, unless there's a gap before them.
          const last = newest.at(-1)?.id;
          const at = current?.query === query ? current.entries.findIndex((e) => e.id === last) : -1;
          if (!current || at < 0) return { query, entries: newest, more: newest.length === HISTORY_PAGE };
          return { ...current, entries: [...newest, ...current.entries.slice(at + 1)] };
        });
      },
      (err: Error) => !left && setFailure(err.message),
    );
    return () => {
      left = true;
    };
  }, [alto, query, version]);

  const loadMore = async () => {
    const last = list?.entries.at(-1)?.id;
    const older = await load(last);
    setList((current) =>
      current?.query === query && current.entries.at(-1)?.id === last
        ? { query, entries: [...current.entries, ...older], more: older.length === HISTORY_PAGE }
        : current,
    );
  };
  return { entries: list?.entries ?? null, failure, loadMore: list?.more ? loadMore : null };
}

/** Settling a conflict. `onSettled` gets the user's choice, or null if it had settled itself. */
export function useConflict(
  folderId: string,
  issue: Extract<SyncIssue, { kind: 'conflict' }>,
  onSettled: (result: ConflictResolution, choice: ConflictChoice | null) => void,
) {
  const alto = useAlto();
  const { path } = issue;
  const resolve = useAction(
    (choice: ConflictChoice | null) => alto.resolveConflict(folderId, path, choice ?? 'local'),
    onSettled,
  );
  // It may have settled itself since it was found: look at both items again
  // first. Offline, they're as they were then.
  const [found] = useLoaded(
    useCallback(() => alto.inspectConflict(folderId, path).catch(() => issue), [alto, folderId, path]),
  );
  const settled = found !== null && (!found.local || !found.remote);
  useEffect(() => {
    if (settled) void resolve.run(null);
  }, [settled]);
  const sides = settled ? null : found;
  return { ...resolve, sides, bothFiles: sides?.local?.isDir === false && sides.remote?.isDir === false };
}
