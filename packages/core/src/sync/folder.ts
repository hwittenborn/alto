import { EXCLUSION_FILE_NAME, Exclusions } from '../exclusions.ts';

import { baseName, depth, formatLocalPath, isWithin, joinPath, parentPath, splitExtension } from '../paths.ts';
import type { Platform } from '../platform.ts';
import { type RcloneClient, RcloneError } from '../rclone/client.ts';
import { parseRcloneTime, precisionToToleranceMs } from '../rclone/time.ts';
import type { RcloneListItem } from '../rclone/types.ts';
import type { AltoStorage, FolderRecord, SyncCheckpoint } from '../storage.ts';
import { conflictIssueId, errorIssueId, massDeletionIssueId, type SyncIssue } from './issues.ts';
import { countBaselineFiles, matchesSnapshot, planSync } from './planner.ts';
import {
  type Baseline,
  type BaselineEntry,
  type DeletedItem,
  type ItemState,
  type Listing,
  otherSide,
  type PlanAction,
  type Side,
  type SideSnapshot,
} from './types.ts';

export type FolderPhase = 'idle' | 'checking' | 'syncing' | 'offline' | 'error' | 'paused';

export type TransferOp =
  'upload' | 'download' | 'delete-local' | 'delete-remote' | 'mkdir-local' | 'mkdir-remote' | 'verify';

export interface FolderProgress {
  done: number;
  total: number;
  current: Array<{ op: TransferOp; path: string }>;
  bytesDone: number;
  bytesTotal: number;
  /** Bytes per second. */
  speed: number;
  /** Estimated seconds remaining, when known. */
  etaSeconds?: number | null;
  /** True while incremental discovery is still scanning remaining subdirectories. */
  discovering?: boolean;
  /** Timestamp (ms) when the sync transfer phase started. */
  startedAt?: number;
}

export interface CheckingDetail {
  stage: 'scanning' | 'local-done' | 'remote-done' | 'comparing';
  count?: number;
}

export interface FolderRuntime {
  phase: FolderPhase;
  /** Detail for the `offline` and `error` phases. */
  message: string | null;
  /** When both sides were last compared in full (a completed sync cycle). */
  lastCheckedAt: number | null;
  progress: FolderProgress | null;
  checkingDetail?: CheckingDetail | null;
  issues: SyncIssue[];
}

export interface RemoteFsInfo {
  /** Modification time precision in ns. */
  precision: number;
  hashes: string[];
  caseInsensitive: boolean;
}

export interface SyncFolderDeps {
  rclone: RcloneClient;
  storage: AltoStorage;
  platform: Platform;
  /** Parallel transfers per folder. */
  concurrency: number;
  /** Optional shared gates across all folders so multi-folder syncs respect global limits. */
  sharedGates?: SharedTransferGates;
  getRemoteInfo(remote: string, signal?: AbortSignal): Promise<RemoteFsInfo>;
  onChange(): void;
}

export type ConflictChoice = 'local' | 'remote' | 'both';

export interface ConflictResolution {
  /**
   * - `resolved`: the chosen version was applied.
   * - `gone`: neither item exists anymore; the conflict was dropped.
   * - `local-only` / `remote-only`: only one item exists anymore, so it was synced.
   */
  outcome: 'resolved' | 'gone' | 'local-only' | 'remote-only';
  /** For `both`: the name the local copy was saved under. */
  conflictCopy?: string;
}

/** Thrown inside a cycle when the folder is being removed or the app quits. */
class CancelledError extends Error {
  constructor() {
    super('Cancelled');
    this.name = 'CancelledError';
  }
}

/** Minimum number of files a sync must want to delete before the guard can trip. */
const MASS_DELETION_MIN = 10;
/** Fraction of the synced files that, when deleted on one side at once, needs confirmation. */
const MASS_DELETION_FRACTION = 0.5;

/**
 * Local files changed this recently may still be being written: a cycle
 * leaves them alone, and they're synced once they've settled.
 */
export const SETTLE_TIME = 2_000;

/**
 * How often, and how many times at most, a stopped upload's partial file is
 * looked at until it stays the same: the server may still be writing out what
 * it had received, and then set the file's time.
 */
const PARTIAL_SETTLE_INTERVAL = 1_000;
const PARTIAL_SETTLE_CHECKS = 10;

/** A side's snapshot that no item matches: the item counts as changed on that side. */
const CHANGED: SideSnapshot = { size: -2, mtime: -2 };

function sameState(a: ItemState | null, b: ItemState | null): boolean {
  if (a === null || b === null) return a === b;
  if (a.isDir !== b.isDir) return false;
  if (a.isDir) return true;
  return a.size === b.size && a.mtime === b.mtime;
}

function toItemState(item: RcloneListItem): ItemState {
  return {
    isDir: item.IsDir,
    size: item.IsDir ? -1 : item.Size,
    mtime: parseRcloneTime(item.ModTime),
    ...(item.ID ? { remoteId: item.ID } : {}),
  };
}

function baselineEntry(local: ItemState, remote: ItemState): BaselineEntry {
  return {
    isDir: local.isDir,
    local: { size: local.size, mtime: local.mtime },
    remote: { size: remote.size, mtime: remote.mtime },
    ...(remote.remoteId ? { remoteId: remote.remoteId } : {}),
  };
}

/** Everything a plan deletes on one side, including what's inside deleted folders. */
function deletionsOn(actions: PlanAction[], side: Side): DeletedItem[] {
  return actions
    .filter((a): a is Extract<PlanAction, { type: 'delete' }> => a.type === 'delete' && a.side === side)
    .flatMap((a) => [a, ...(a.contents ?? [])]);
}

function errorMessage(err: unknown): string {
  if (err instanceof RcloneError) return err.message;
  if (err instanceof Error) return err.message;
  return String(err);
}

/** Transient failures that resolve themselves on the next cycle; not worth showing. */
function isTransient(err: unknown): boolean {
  return /source file is being updated|can't copy - source file is being updated|file changed as we read it/i.test(
    errorMessage(err),
  );
}

/** Provider rate-limit / congestion responses where slowing down avoids temporary blocks. */
function isRateLimit(err: unknown): boolean {
  return /429|rate.?limit|userRateLimitExceeded|too many requests|slow down|503|service unavailable|backendError/i.test(
    errorMessage(err),
  );
}

function sleepWithSignal(ms: number, signal: AbortSignal): Promise<void> {
  if (ms <= 0 || signal.aborted) return Promise.resolve();
  return new Promise((resolve) => {
    const timer = setTimeout(() => {
      signal.removeEventListener('abort', onAbort);
      resolve();
    }, ms);
    const onAbort = () => {
      clearTimeout(timer);
      resolve();
    };
    signal.addEventListener('abort', onAbort, { once: true });
  });
}

/**
 * AIMD (Additive Increase / Multiplicative Decrease) concurrency gate:
 * starts at `maxConcurrency`, backs off when the cloud provider throttles,
 * and ramps back up after sustained successes.
 */
export class AdaptiveGate {
  private activeLimit: number;
  private inFlight = 0;
  private backoffMs = 0;
  private cooldownUntil = 0;
  private successStreak = 0;
  private readonly waiters: Array<() => void> = [];

  constructor(private maxConcurrency: number) {
    this.activeLimit = Math.max(1, maxConcurrency);
  }

  setMaxConcurrency(max: number): void {
    this.maxConcurrency = Math.max(1, max);
    this.activeLimit = this.maxConcurrency;
    this.wake();
  }

  private wake(): void {
    let available = Math.max(0, this.activeLimit - this.inFlight);
    while (this.waiters.length > 0 && available > 0) {
      available--;
      this.waiters.shift()!();
    }
  }

  async acquire(signal: AbortSignal): Promise<boolean> {
    while (!signal.aborted) {
      const waitMs = this.cooldownUntil - Date.now();
      if (waitMs > 0) {
        await sleepWithSignal(Math.min(waitMs, 500), signal);
        continue;
      }
      if (this.inFlight < this.activeLimit) {
        this.inFlight++;
        return true;
      }
      await new Promise<void>((resolve) => {
        const waiter = () => {
          signal.removeEventListener('abort', onAbort);
          resolve();
        };
        const onAbort = () => {
          const idx = this.waiters.indexOf(waiter);
          if (idx >= 0) this.waiters.splice(idx, 1);
          resolve();
        };
        signal.addEventListener('abort', onAbort, { once: true });
        this.waiters.push(waiter);
      });
    }
    return false;
  }

  release(): void {
    if (this.inFlight > 0) this.inFlight--;
    this.wake();
  }

  onSuccess(): void {
    this.successStreak++;
    if (this.successStreak >= 20) {
      this.successStreak = 0;
      this.backoffMs = Math.floor(this.backoffMs / 2);
      if (this.activeLimit < this.maxConcurrency) {
        this.activeLimit++;
        this.wake();
      }
    }
  }

  onRateLimit(): void {
    this.successStreak = 0;
    this.activeLimit = Math.max(1, Math.floor(this.activeLimit / 2));
    this.backoffMs = this.backoffMs === 0 ? 2_000 : Math.min(30_000, this.backoffMs * 2);
    this.cooldownUntil = Math.max(this.cooldownUntil, Date.now() + this.backoffMs);
  }
}

export interface SharedTransferGates {
  gate: AdaptiveGate;
  smallGate: AdaptiveGate;
  largeGate: AdaptiveGate;
}

export function createSharedTransferGates(concurrency: number): SharedTransferGates {
  const clamped = Math.max(1, Math.min(12, Math.round(concurrency)));
  return {
    gate: new AdaptiveGate(clamped),
    smallGate: new AdaptiveGate(clamped),
    largeGate: new AdaptiveGate(Math.min(clamped, 4)),
  };
}

/** Run `fn` across `items` with adaptive concurrency without queuing all closures upfront. */
async function runPool<T>(
  items: readonly T[],
  concurrency: number,
  signal: AbortSignal,
  fn: (item: T) => Promise<void>,
  gate?: AdaptiveGate,
): Promise<void> {
  if (items.length === 0 || signal.aborted) return;
  const workers = gate
    ? Math.min(Math.max(12, concurrency), items.length)
    : Math.min(Math.max(1, concurrency), items.length);
  let next = 0;
  await Promise.all(
    Array.from({ length: workers }, async () => {
      while (!signal.aborted) {
        if (gate) {
          const ok = await gate.acquire(signal);
          if (!ok) return;
          const index = next++;
          if (index >= items.length) {
            gate.release();
            return;
          }
          try {
            await fn(items[index]!);
          } finally {
            gate.release();
          }
        } else {
          const index = next++;
          if (index >= items.length) return;
          await fn(items[index]!);
        }
      }
    }),
  );
}

/**
 * One local folder paired with a folder on a remote, and everything needed to
 * keep the two in sync: listing, planning, executing and conflict resolution.
 *
 * All mutating work is serialised through an internal lock so a sync cycle,
 * a conflict resolution and removal never interleave.
 */
export class SyncFolder {
  readonly record: FolderRecord;
  runtime: FolderRuntime = {
    phase: 'idle',
    message: null,
    lastCheckedAt: null,
    progress: null,
    issues: [],
  };
  /** Set when something changed mid-cycle and another cycle should follow right away. */
  needsResync = false;
  /** Local files the last cycle left alone because they were still changing (see SETTLE_TIME). */
  settling: string[] = [];
  /** Duration of the last full scan (ms), used to adapt poll frequency for huge folders. */
  lastScanDurationMs = 0;

  private readonly deps: SyncFolderDeps;
  private baseline: Baseline | null = null;
  private cycleRunning = false;
  private readonly pendingBaseline = new Map<string, BaselineEntry | null>();
  private readonly issues = new Map<string, SyncIssue>();
  private readonly allowMassDeletion = new Set<Side>();
  private readonly heldDeletions = new Map<Side, string[]>();
  private lock: Promise<unknown> = Promise.resolve();
  private abort = new AbortController();
  /** Signal of the operation currently holding the lock. */
  private signal: AbortSignal = this.abort.signal;
  private activeGates: { gate: AdaptiveGate; smallGate: AdaptiveGate; largeGate: AdaptiveGate } | null = null;
  private destroyed = false;

  constructor(record: FolderRecord, deps: SyncFolderDeps) {
    this.record = record;
    this.deps = deps;
    if (record.paused) this.runtime.phase = 'paused';
  }

  get id(): string {
    return this.record.id;
  }

  /** rclone fs string for the local side. */
  get localFs(): string {
    return this.record.localPath;
  }

  /** rclone fs string for the remote side. */
  get remoteFs(): string {
    return `${this.record.remote}:${this.record.remotePath}`;
  }

  /** Whether a cycle is running: the engine follows up on what's asked for meanwhile once it ends. */
  get busy(): boolean {
    return this.cycleRunning;
  }

  /** Update parallel transfer concurrency immediately for active and subsequent sync cycles (clamped to 1–12). */
  setConcurrency(concurrency: number): void {
    const clamped = Math.max(1, Math.min(12, Math.round(concurrency)));
    this.deps.concurrency = clamped;
    const gates = this.deps.sharedGates ?? this.activeGates;
    if (gates) {
      gates.gate.setMaxConcurrency(clamped);
      gates.smallGate.setMaxConcurrency(clamped);
      gates.largeGate.setMaxConcurrency(Math.min(clamped, 4));
    }
  }

  private fs(side: Side): string {
    return side === 'local' ? this.localFs : this.remoteFs;
  }

  private update(patch: Partial<FolderRuntime>): void {
    this.runtime = { ...this.runtime, ...patch, issues: [...this.issues.values()] };
    this.deps.onChange();
  }

  private withLock<T>(fn: () => Promise<T>): Promise<T> {
    const start = () => {
      this.signal = this.abort.signal;
      return fn();
    };
    const run = this.lock.then(start, start);
    this.lock = run.catch(() => {});
    return run;
  }

  private checkCancelled(): void {
    if (this.signal.aborted) throw new CancelledError();
  }

  // --- baseline ------------------------------------------------------------

  private async loadBaseline(): Promise<Baseline> {
    if (!this.baseline) this.baseline = await this.deps.storage.loadBaseline(this.id);
    return this.baseline;
  }

  private setBaseline(path: string, entry: BaselineEntry | null): void {
    if (!this.baseline) return;
    if (entry) this.baseline.set(path, entry);
    else this.baseline.delete(path);
    this.pendingBaseline.set(path, entry);
  }

  private async flushBaseline(): Promise<void> {
    if (this.pendingBaseline.size === 0 || this.destroyed) return;
    const upserts = new Map<string, BaselineEntry>();
    const deletes = new Set<string>();
    for (const [path, entry] of this.pendingBaseline) {
      if (entry) upserts.set(path, entry);
      else deletes.add(path);
    }
    this.pendingBaseline.clear();
    await this.deps.storage.updateBaseline(this.id, { upserts, deletes });
  }

  // --- issues --------------------------------------------------------------

  private addIssue(issue: SyncIssue, into: Map<string, SyncIssue>): void {
    const existing = this.issues.get(issue.id);
    into.set(issue.id, existing ? { ...issue, detectedAt: existing.detectedAt } : issue);
  }

  dismissIssue(issueId: string): void {
    const issue = this.issues.get(issueId);
    if (!issue || issue.kind === 'conflict') return;
    this.issues.delete(issueId);
    if (issue.kind === 'mass-deletion') this.heldDeletions.delete(issue.side);
    this.update({});
  }

  // --- listing -------------------------------------------------------------

  private async statSide(side: Side, path: string): Promise<ItemState | null> {
    try {
      const item = await this.deps.rclone.stat(
        this.fs(side),
        path,
        { noMimeType: true },
        {
          signal: this.signal,
        },
      );
      return item ? toItemState(item) : null;
    } catch (err) {
      if (err instanceof RcloneError && err.isNotFound) return null;
      throw err;
    }
  }

  private async listSide(side: Side): Promise<Listing> {
    if (side === 'local' && this.deps.platform.localFs.listDir) {
      const listing = await this.deps.platform.localFs.listDir(this.record.localPath, this.signal);
      this.checkCancelled();
      return listing;
    }
    const items = await this.deps.rclone.list(
      this.fs(side),
      '',
      { recurse: true, noMimeType: true },
      { signal: this.signal },
    );
    const listing: Listing = new Map();
    for (let i = 0; i < items.length; i++) {
      const item = items[i]!;
      listing.set(item.Path, toItemState(item));
      // Yield periodically so 300k+ item lists don't stall UI/IPC responsiveness.
      if ((i + 1) % 5_000 === 0) {
        await new Promise<void>((r) => setTimeout(r, 0));
        this.checkCancelled();
      }
    }
    return listing;
  }

  /** `path` and everything inside it on one side (empty when it doesn't exist). */
  private async listSubtree(side: Side, path: string): Promise<Listing> {
    const listing: Listing = new Map();
    const item = await this.statSide(side, path);
    if (!item) return listing;
    listing.set(path, item);
    if (item.isDir) {
      const items = await this.deps.rclone.list(
        this.fs(side),
        path,
        { recurse: true, noMimeType: true },
        { signal: this.signal },
      );
      for (const child of items) listing.set(child.Path, toItemState(child));
    }
    return listing;
  }

  private async readExclusions(): Promise<Exclusions> {
    const text = await this.deps.platform.localFs.readTextFile(joinPath(this.record.localPath, EXCLUSION_FILE_NAME));
    return Exclusions.parse(text ?? '');
  }

  // --- cycle ---------------------------------------------------------------

  /** Run one full sync cycle. Safe to call while another is running (they queue). */
  sync(): Promise<void> {
    return this.withLock(() => this.runCycle());
  }

  /**
   * Sync only these paths (and what's inside them): local changes the file
   * watcher reported. Only they are compared, so a change doesn't wait for
   * both sides to be listed in full. The planner and the safety checks are a
   * full cycle's; anything a narrow cycle can't judge falls back to one.
   */
  syncPaths(paths: readonly string[]): Promise<void> {
    // Paths inside another one are covered by it.
    const scope = [...new Set(paths)].filter((p) => !paths.some((other) => other !== p && isWithin(p, other)));
    return this.withLock(() => this.runCycle(scope));
  }

  private async runCycle(scope?: string[]): Promise<void> {
    if (this.destroyed || this.record.paused) return;
    this.cycleRunning = true;
    try {
      await this.cycle(scope);
    } finally {
      this.cycleRunning = false;
    }
  }

  private async cycle(scope?: string[]): Promise<void> {
    this.needsResync = false;
    this.settling = [];
    this.update({ phase: 'checking', message: null, progress: null, checkingDetail: { stage: 'scanning' } });

    const cycleIssues = new Map<string, SyncIssue>();
    const now = Date.now();
    const pushError = (path: string, message: string) =>
      this.addIssue({ id: errorIssueId(path, message), kind: 'error', path, message, detectedAt: now }, cycleIssues);

    try {
      const localFs = this.deps.platform.localFs;
      const root = await localFs.stat(this.record.localPath);
      if (!root?.isDir) {
        // Never propagate a vanished local folder (unmounted drive, moved folder…).
        this.update({
          phase: 'error',
          message: `The local folder '${formatLocalPath(this.record.localPath, localFs.homeDir)}' doesn't exist.`,
        });
        return;
      }

      const info = await this.deps.getRemoteInfo(this.record.remote, this.signal);
      const tolerance = precisionToToleranceMs(info.precision);

      if (scope) {
        const synced = await this.loadBaseline();
        const narrowed = await this.planPaths(scope, synced, tolerance, info);
        if (narrowed) {
          await this.runNarrowCycle(scope, narrowed, info, now);
          return;
        }
      } else if (
        localFs.listDirShallow &&
        this.deps.storage.loadBaselineDir &&
        this.deps.storage.loadCheckpoints &&
        this.deps.storage.saveCheckpoints &&
        this.deps.storage.clearCheckpoints
      ) {
        const existingCheckpoints = await this.deps.storage.loadCheckpoints(this.id);
        const resumePending = existingCheckpoints.some((c) => c.status === 'pending');
        const largeFolder =
          resumePending || (await localFs.hasMoreEntries?.(this.record.localPath, 500, this.signal)) === true;
        if (largeFolder) {
          await this.runIncrementalCycle(info, tolerance, cycleIssues, pushError, existingCheckpoints);
          return;
        }
      }

      const synced = await this.loadBaseline();

      let remoteRootMissing = false;
      let localDone = false;
      let remoteDone = false;
      const scanStarted = Date.now();
      const [local, remote] = await Promise.all([
        this.listSide('local').then((l) => {
          localDone = true;
          this.deps.platform.log?.(
            'debug',
            `[${this.record.remote}:${this.record.remotePath}] local scan done: ${l.size} items (${Date.now() - scanStarted}ms)`,
          );
          if (!remoteDone) this.update({ checkingDetail: { stage: 'local-done', count: l.size } });
          return l;
        }),
        this.listSide('remote')
          .then((r) => {
            remoteDone = true;
            this.deps.platform.log?.(
              'debug',
              `[${this.record.remote}:${this.record.remotePath}] remote scan done: ${r.size} items (${Date.now() - scanStarted}ms)`,
            );
            if (!localDone) this.update({ checkingDetail: { stage: 'remote-done', count: r.size } });
            return r;
          })
          .catch((err) => {
            remoteDone = true;
            if (err instanceof RcloneError && err.isDirNotFound) {
              remoteRootMissing = true;
              return new Map() as Listing;
            }
            throw err;
          }),
      ]);
      this.lastScanDurationMs = Date.now() - scanStarted;
      this.checkCancelled();
      this.update({ checkingDetail: { stage: 'comparing', count: Math.max(local.size, remote.size) } });
      await new Promise<void>((r) => setTimeout(r, 0));
      const baseline = this.holdBackSettling(local, remote, synced);

      // Sync the shared exclusion file first, so rules changed on another
      // client apply to this very cycle.
      const ignorePlan = planSync({
        local,
        remote,
        baseline,
        mtimeTolerance: tolerance,
        only: [EXCLUSION_FILE_NAME],
      });
      if (ignorePlan.actions.length > 0) {
        if (remoteRootMissing) await this.ensureRemoteRoot();
        remoteRootMissing = false;
        await this.execute(ignorePlan.actions, info, cycleIssues, pushError);
      }
      for (const map of [local, remote]) map.delete(EXCLUSION_FILE_NAME);
      const exclusions = await this.readExclusions();
      const restBaseline = baseline.has(EXCLUSION_FILE_NAME) ? new Map(baseline) : baseline;
      if (restBaseline !== baseline) restBaseline.delete(EXCLUSION_FILE_NAME);

      const plan = planSync({
        local,
        remote,
        baseline: restBaseline,
        exclusions,
        mtimeTolerance: tolerance,
        remoteCaseInsensitive: info.caseInsensitive,
      });
      this.deps.platform.log?.(
        'debug',
        `[${this.record.remote}:${this.record.remotePath}] plan: ${plan.summary.uploads} uploads, ${plan.summary.downloads} downloads, ${plan.summary.localDeletes + plan.summary.remoteDeletes} deletes, ${plan.summary.conflicts} conflicts`,
      );

      // Guard against propagating a mass deletion (wrong folder emptied,
      // remote folder wiped by another client, …) without confirmation.
      const totalFiles = countBaselineFiles(restBaseline);
      let held = false;
      for (const side of ['local', 'remote'] as const) {
        const deletions = deletionsOn(plan.actions, side);
        const fileDeletions = deletions.filter((a) => !a.expected.isDir).length;
        if (this.isMassDeletion(side, fileDeletions, totalFiles)) {
          held = true;
          this.heldDeletions.set(
            side,
            deletions.map((a) => a.path),
          );
          this.addIssue(
            {
              id: massDeletionIssueId(side),
              kind: 'mass-deletion',
              side,
              count: fileDeletions,
              total: totalFiles,
              detectedAt: now,
            },
            cycleIssues,
          );
        }
      }

      // Release large local/remote listings before transfers start so GC can reclaim them.
      local.clear();
      remote.clear();

      if (held) {
        // Keep previously detected conflicts visible while waiting.
        for (const issue of this.issues.values()) {
          if (issue.kind === 'conflict') cycleIssues.set(issue.id, issue);
        }
        this.replaceIssues(cycleIssues);
        this.update({ phase: 'idle', progress: null, checkingDetail: null, lastCheckedAt: Date.now() });
        return;
      }

      if (remoteRootMissing && plan.actions.length > 0) await this.ensureRemoteRoot();
      await this.execute(plan.actions, info, cycleIssues, pushError);
      this.allowMassDeletion.clear();
      this.heldDeletions.clear();

      this.replaceIssues(cycleIssues);
      this.update({ phase: 'idle', message: null, progress: null, checkingDetail: null, lastCheckedAt: Date.now() });
      if (this.baseline && this.baseline.size >= 50_000) this.baseline = null;
    } catch (err) {
      await this.flushBaseline().catch(() => {});
      if (err instanceof CancelledError || this.signal.aborted) {
        this.update({ phase: this.record.paused ? 'paused' : 'idle', progress: null, checkingDetail: null });
        return;
      }
      // Keep last known issues; report the folder-level failure.
      for (const issue of this.issues.values()) cycleIssues.set(issue.id, issue);
      this.replaceIssues(cycleIssues);
      if (err instanceof RcloneError && err.isConnectivity) {
        this.update({ phase: 'offline', message: err.message, progress: null, checkingDetail: null });
      } else {
        this.update({ phase: 'error', message: errorMessage(err), progress: null, checkingDetail: null });
      }
    }
  }

  /**
   * Incremental subfolder-by-subfolder sync for large folders (300k–2M+ files):
   * discovers directories lazily and starts uploading immediately without
   * loading the entire tree into RAM or deleting files on incomplete scans.
   */
  private async runIncrementalCycle(
    info: RemoteFsInfo,
    tolerance: number | null,
    cycleIssues: Map<string, SyncIssue>,
    pushError: (path: string, message: string) => void,
    initialCheckpoints: SyncCheckpoint[],
  ): Promise<void> {
    const signal = this.signal;
    const localFs = this.deps.platform.localFs;
    const storage = this.deps.storage;
    const listLocalShallow = localFs.listDirShallow!.bind(localFs);
    const loadBaselineDir = storage.loadBaselineDir!.bind(storage);
    const saveCheckpoints = storage.saveCheckpoints!.bind(storage);
    const clearCheckpoints = storage.clearCheckpoints!.bind(storage);

    const group = `alto-folder-${this.id}`;
    const scanStarted = Date.now();
    const exclusions = await this.readExclusions();
    this.checkCancelled();

    const doneDirs = new Set<string>();
    const pendingQueue: string[] = [];
    for (const cp of initialCheckpoints) {
      if (cp.status === 'done') doneDirs.add(cp.dirPath);
      else pendingQueue.push(cp.dirPath);
    }
    if (pendingQueue.length === 0) {
      pendingQueue.push('');
      await saveCheckpoints(this.id, [{ dirPath: '', status: 'pending', updatedAt: Date.now() }]);
    }
    const queuedDirs = new Set<string>(pendingQueue);
    this.deps.platform.log?.(
      'debug',
      `[${this.record.remote}:${this.record.remotePath}] [incremental] start: ${pendingQueue.length} pending, ${doneDirs.size} done`,
    );

    const progress: FolderProgress = {
      done: 0,
      total: 0,
      current: [],
      bytesDone: 0,
      bytesTotal: 0,
      speed: 0,
      etaSeconds: null,
      discovering: true,
      startedAt: Date.now(),
    };
    let discoveredTotal = 0;
    let discoveredBytes = 0;
    let lastPublished = 0;
    let publishTimer: ReturnType<typeof setTimeout> | null = null;
    const flushPublish = () => {
      if (publishTimer) {
        clearTimeout(publishTimer);
        publishTimer = null;
      }
      if (!signal.aborted && progress.total > 0) {
        lastPublished = Date.now();
        this.update({ phase: 'syncing', progress: { ...progress }, checkingDetail: null });
      }
    };
    const publish = () => {
      if (signal.aborted || progress.total === 0) return;
      const elapsed = Date.now() - lastPublished;
      if (elapsed >= 1_000) {
        flushPublish();
      } else if (!publishTimer) {
        publishTimer = setTimeout(flushPublish, 1_000 - elapsed);
      }
    };
    const begin = (op: TransferOp, path: string) => {
      progress.current = [...progress.current, { op, path }];
      publish();
    };
    const end = (path: string) => {
      progress.current = progress.current.filter((c) => c.path !== path);
      progress.done += 1;
      publish();
    };

    let completedBytes = 0;
    const etaEstimator = createEtaEstimator();
    const pollStats = () => {
      if (progress.total === 0) return;
      void this.deps.rclone
        .stats(group)
        .then((stats) => {
          const now = Date.now();
          const bytesDone = Math.max(completedBytes, Math.min(stats.bytes, progress.bytesTotal || stats.bytes));
          const activeSpeed = (stats.transferring ?? []).reduce(
            (sum, item) => sum + (item.speed || item.speedAvg || 0),
            0,
          );
          const { speed, etaSeconds } = etaEstimator.update({
            now,
            startedAt: progress.startedAt ?? now,
            bytesDone,
            bytesTotal: progress.bytesTotal,
            itemsDone: progress.done,
            itemsTotal: progress.total,
            activeSpeed,
            statsSpeed: stats.speed,
          });
          progress.speed = speed;
          progress.bytesDone = bytesDone;
          progress.etaSeconds = etaSeconds;
          publish();
        })
        .catch(() => {});
    };
    const poll = setInterval(pollStats, 1_000);

    // Instant SQLite cache lookup (< 2 ms) + stale-while-revalidate background refresh
    // so reopening Alto immediately shows total & remaining files/bytes without waiting.
    if (storage.countBaselineFiles) {
      const cachedStats = storage.loadFolderStats ? await storage.loadFolderStats(this.id).catch(() => null) : null;
      const syncedNow = await storage.countBaselineFiles(this.id).catch(() => ({ files: 0, bytes: 0 }));
      if (cachedStats) {
        const estRemainingFiles = Math.max(0, cachedStats.localFiles - syncedNow.files);
        const estRemainingBytes = Math.max(0, cachedStats.localBytes - syncedNow.bytes);
        if (estRemainingFiles > 0) {
          progress.total = Math.max(discoveredTotal, estRemainingFiles + progress.done);
          progress.bytesTotal = Math.max(discoveredBytes, estRemainingBytes + completedBytes);
          flushPublish();
        }
      }

      const isStale = !cachedStats || Date.now() - cachedStats.updatedAt > 15 * 60_000;
      if (isStale && localFs.countLocalStats) {
        void Promise.all([
          localFs.countLocalStats(this.record.localPath, signal),
          storage.countBaselineFiles(this.id),
        ])
          .then(async ([localStats, syncedStats]) => {
            const nowTs = Date.now();
            await storage
              .saveFolderStats?.(this.id, {
                localFiles: localStats.files,
                localBytes: localStats.bytes,
                updatedAt: nowTs,
              })
              .catch(() => {});
            if (signal.aborted || producerDone) return;
            const estRemainingFiles = Math.max(0, localStats.files - syncedStats.files);
            const estRemainingBytes = Math.max(0, localStats.bytes - syncedStats.bytes);
            progress.total = Math.max(discoveredTotal, estRemainingFiles + progress.done);
            progress.bytesTotal = Math.max(discoveredBytes, estRemainingBytes + completedBytes);
            flushPublish();
          })
          .catch(() => {});
      }
    }

    type DirWork = {
      dirPath: string;
      remoteMissing: boolean;
      mkdirs: Extract<PlanAction, { type: 'mkdir' }>[];
      verifies: Extract<PlanAction, { type: 'verify' }>[];
      copies: Extract<PlanAction, { type: 'copy' }>[];
    };
    const MAX_BUFFERED_DIRS = 2;
    const buffer: DirWork[] = [];
    let producerDone = false;
    let producerError: unknown = null;
    let wakeProducer: (() => void) | null = null;
    let wakeConsumer: (() => void) | null = null;

    const notifyProducer = () => {
      const fn = wakeProducer;
      wakeProducer = null;
      fn?.();
    };
    const notifyConsumer = () => {
      const fn = wakeConsumer;
      wakeConsumer = null;
      fn?.();
    };
    const onAbortWake = () => {
      notifyProducer();
      notifyConsumer();
    };
    signal.addEventListener('abort', onAbortWake, { once: true });

    const concurrency = Math.max(1, this.deps.concurrency);
    const { gate, smallGate, largeGate } = this.deps.sharedGates ?? createSharedTransferGates(concurrency);
    if (!this.deps.sharedGates) this.activeGates = { gate, smallGate, largeGate };
    const guarded = async (path: string, op: TransferOp, fn: () => Promise<void>) => {
      if (signal.aborted) return;
      begin(op, path);
      try {
        await fn();
        gate.onSuccess();
        smallGate.onSuccess();
        largeGate.onSuccess();
      } catch (err) {
        if (signal.aborted) return;
        if (isRateLimit(err)) {
          gate.onRateLimit();
          smallGate.onRateLimit();
          largeGate.onRateLimit();
          this.needsResync = true;
        } else if (isTransient(err)) {
          this.needsResync = true;
        } else {
          pushError(path, errorMessage(err));
        }
      } finally {
        end(path);
      }
    };

    const persistBatch = async (upserts: Map<string, BaselineEntry>) => {
      if (upserts.size === 0) return;
      const copy = new Map(upserts);
      upserts.clear();
      await storage.updateBaseline(this.id, { upserts: copy, deletes: new Set() });
    };

    const producer = (async () => {
      try {
        let scannedItems = 0;
        while (pendingQueue.length > 0 && !signal.aborted) {
          const dirPath = pendingQueue.shift()!;
          if (doneDirs.has(dirPath)) continue;

          while (buffer.length >= MAX_BUFFERED_DIRS && !signal.aborted) {
            await new Promise<void>((r) => {
              wakeProducer = r;
            });
          }
          if (signal.aborted) break;

          let remoteMissing = false;
          const [local, remoteItems] = await Promise.all([
            listLocalShallow(this.record.localPath, dirPath, signal),
            this.deps.rclone
              .list(this.remoteFs, dirPath, { recurse: false, noMimeType: true }, { signal })
              .catch((err) => {
                if (err instanceof RcloneError && err.isDirNotFound) {
                  remoteMissing = true;
                  return [] as RcloneListItem[];
                }
                throw err;
              }),
          ]);
          this.checkCancelled();

          const remote: Listing = new Map();
          for (const item of remoteItems) {
            const rel = dirPath && !item.Path.startsWith(`${dirPath}/`) ? joinPath(dirPath, item.Name) : item.Path;
            remote.set(rel, toItemState(item));
          }

          scannedItems += Math.max(local.size, remote.size);
          if (progress.total === 0) {
            this.update({ checkingDetail: { stage: 'comparing', count: scannedItems } });
          }

          // Queue child directories (excluding ignored ones) for incremental traversal.
          const newCheckpoints: SyncCheckpoint[] = [];
          const nowTs = Date.now();
          for (const [rel, item] of local) {
            if (!item.isDir || exclusions.isExcluded(rel, true)) continue;
            if (!doneDirs.has(rel) && !queuedDirs.has(rel)) {
              queuedDirs.add(rel);
              pendingQueue.push(rel);
              newCheckpoints.push({ dirPath: rel, status: 'pending', updatedAt: nowTs });
            }
          }
          for (const [rel, item] of remote) {
            if (!item.isDir || exclusions.isExcluded(rel, true)) continue;
            if (!doneDirs.has(rel) && !queuedDirs.has(rel)) {
              queuedDirs.add(rel);
              pendingQueue.push(rel);
              newCheckpoints.push({ dirPath: rel, status: 'pending', updatedAt: nowTs });
            }
          }
          if (newCheckpoints.length > 0) await saveCheckpoints(this.id, newCheckpoints);

          const dirBaseline = await loadBaselineDir(this.id, dirPath);
          const heldBaseline = this.holdBackSettling(local, remote, dirBaseline);
          const plan = planSync({
            local,
            remote,
            baseline: heldBaseline,
            exclusions,
            mtimeTolerance: tolerance,
            remoteCaseInsensitive: info.caseInsensitive,
          });

          const recordBatch = new Map<string, BaselineEntry>();
          const mkdirs: Extract<PlanAction, { type: 'mkdir' }>[] = [];
          const verifies: Extract<PlanAction, { type: 'verify' }>[] = [];
          const rawCopies: Extract<PlanAction, { type: 'copy' }>[] = [];

          for (const a of plan.actions) {
            // Never delete or replace items during an incomplete incremental scan.
            if (a.type === 'delete' || a.type === 'replace' || a.type === 'forget') continue;
            if (a.type === 'record') {
              recordBatch.set(a.path, baselineEntry(a.local, a.remote));
              if (recordBatch.size >= 200) await persistBatch(recordBatch);
            } else if (a.type === 'error') {
              pushError(a.path, a.message);
            } else if (a.type === 'conflict') {
              this.addIssue(
                {
                  id: conflictIssueId(a.path),
                  kind: 'conflict',
                  path: a.path,
                  reason: a.reason,
                  local: a.local,
                  remote: a.remote,
                  detectedAt: Date.now(),
                },
                cycleIssues,
              );
            } else if (a.type === 'mkdir') {
              mkdirs.push(a);
              discoveredTotal++;
              progress.total = Math.max(progress.total, discoveredTotal);
            } else if (a.type === 'verify') {
              verifies.push(a);
              discoveredTotal++;
              progress.total = Math.max(progress.total, discoveredTotal);
            } else if (a.type === 'copy') {
              rawCopies.push(a);
              discoveredTotal++;
              progress.total = Math.max(progress.total, discoveredTotal);
              if (a.source.size > 0) {
                discoveredBytes += a.source.size;
                progress.bytesTotal = Math.max(progress.bytesTotal, discoveredBytes);
              }
            }
          }
          await persistBatch(recordBatch);

          const copies = interleaveCopies(rawCopies);
          this.deps.platform.log?.(
            'debug',
            `[${this.record.remote}:${this.record.remotePath}] [incremental] dir '${dirPath || '/'}': ${copies.length} transfers, ${verifies.length} verifies, ${mkdirs.length} mkdirs`,
          );
          if (progress.total > 0) publish();

          buffer.push({ dirPath, remoteMissing, mkdirs, verifies, copies });
          notifyConsumer();
        }
      } catch (err) {
        producerError = err;
      } finally {
        producerDone = true;
        progress.discovering = false;
        progress.total = discoveredTotal;
        progress.bytesTotal = discoveredBytes;
        flushPublish();
        notifyConsumer();
      }
    })();

    const consumer = (async () => {
      while (!signal.aborted) {
        while (buffer.length === 0 && !producerDone && !signal.aborted) {
          await new Promise<void>((r) => {
            wakeConsumer = r;
          });
        }
        if (signal.aborted) break;
        const work = buffer.shift();
        if (!work) {
          if (producerDone) break;
          continue;
        }
        notifyProducer();

        const dirUpserts = new Map<string, BaselineEntry>();
        const recordAsync = async (path: string, entry: BaselineEntry) => {
          dirUpserts.set(path, entry);
          if (dirUpserts.size >= 100) await persistBatch(dirUpserts);
        };

        if (work.remoteMissing && (work.mkdirs.length > 0 || work.copies.length > 0)) {
          if (work.dirPath === '') await this.ensureRemoteRoot();
          else await this.deps.rclone.mkdir(this.remoteFs, work.dirPath, { signal });
        }

        if (work.mkdirs.length > 0) {
          await runPool(
            work.mkdirs,
            concurrency,
            signal,
            (a) =>
              guarded(a.path, a.side === 'local' ? 'mkdir-local' : 'mkdir-remote', async () => {
                await this.deps.rclone.mkdir(this.fs(a.side), a.path, { signal });
                const [l, r] = await Promise.all([this.statSide('local', a.path), this.statSide('remote', a.path)]);
                if (l?.isDir && r?.isDir) await recordAsync(a.path, baselineEntry(l, r));
              }),
            gate,
          );
        }

        if (work.verifies.length > 0) {
          await runPool(
            work.verifies,
            concurrency,
            signal,
            (a) =>
              guarded(a.path, 'verify', async () => {
                const same = await this.sameContents(a.path, info);
                if (same) {
                  await recordAsync(a.path, baselineEntry(a.local, a.remote));
                } else {
                  this.addIssue(
                    {
                      id: conflictIssueId(a.path),
                      kind: 'conflict',
                      path: a.path,
                      reason: a.reason,
                      local: a.local,
                      remote: a.remote,
                      detectedAt: Date.now(),
                    },
                    cycleIssues,
                  );
                }
              }),
            gate,
          );
        }

        if (work.copies.length > 0) {
          const batchPostStat = work.copies.length >= 2;
          const uploadedBatch: Array<{ path: string; source: ItemState }> = [];
          await runCopyPool(
            work.copies,
            concurrency,
            signal,
            (a) =>
              guarded(a.path, a.from === 'local' ? 'upload' : 'download', async () => {
                const target = otherSide(a.from);
                if (!(a.from === 'local' && a.expectedTarget === null)) {
                  const current = await this.statSide(target, a.path);
                  if (!sameState(current, a.expectedTarget)) {
                    this.needsResync = true;
                    return;
                  }
                }
                try {
                  await this.deps.rclone.copyFile(this.fs(a.from), a.path, this.fs(target), a.path, {
                    signal,
                    group,
                  });
                } catch (err) {
                  if (a.from === 'local') await this.notePartialUpload(a.path, a.expectedTarget);
                  throw err;
                }
                if (batchPostStat && a.from === 'local') {
                  completedBytes += Math.max(0, a.source.size);
                  progress.bytesDone = Math.max(progress.bytesDone, completedBytes);
                  uploadedBatch.push({ path: a.path, source: a.source });
                  await recordAsync(a.path, baselineEntry(a.source, a.source));
                } else {
                  const after = await this.statSide(target, a.path);
                  if (!after) throw new Error("The copied file couldn't be found afterwards.");
                  completedBytes += Math.max(0, a.source.size);
                  progress.bytesDone = Math.max(progress.bytesDone, completedBytes);
                  await recordAsync(
                    a.path,
                    a.from === 'local' ? baselineEntry(a.source, after) : baselineEntry(after, a.source),
                  );
                }
              }),
            smallGate,
            largeGate,
          );
          if (uploadedBatch.length > 0 && !signal.aborted) {
            const remoteItems = await this.deps.rclone
              .list(this.remoteFs, work.dirPath, { recurse: false, noMimeType: true }, { signal })
              .catch(() => null);
            const byPath = new Map<string, ItemState>();
            if (remoteItems) {
              for (const item of remoteItems) {
                const rel =
                  work.dirPath && !item.Path.startsWith(`${work.dirPath}/`)
                    ? joinPath(work.dirPath, item.Name)
                    : item.Path;
                byPath.set(rel, toItemState(item));
              }
            }
            for (const u of uploadedBatch) {
              if (signal.aborted) break;
              let remoteState = byPath.get(u.path);
              if (!remoteState) {
                remoteState = (await this.statSide('remote', u.path)) ?? undefined;
              }
              if (remoteState) {
                await recordAsync(u.path, baselineEntry(u.source, remoteState));
              }
            }
          }
        }

        await persistBatch(dirUpserts);
        if (!signal.aborted) {
          doneDirs.add(work.dirPath);
          await saveCheckpoints(this.id, [{ dirPath: work.dirPath, status: 'done', updatedAt: Date.now() }]);
        }
      }
    })();

    try {
      await Promise.all([producer, consumer]);
      if (producerError) throw producerError;
      this.checkCancelled();
      this.lastScanDurationMs = Date.now() - scanStarted;
      await clearCheckpoints(this.id);
      this.replaceIssues(cycleIssues);
      this.update({ phase: 'idle', message: null, progress: null, checkingDetail: null, lastCheckedAt: Date.now() });
    } catch (err) {
      if (err instanceof CancelledError || this.signal.aborted) {
        this.update({ phase: this.record.paused ? 'paused' : 'idle', progress: null, checkingDetail: null });
        return;
      }
      for (const issue of this.issues.values()) cycleIssues.set(issue.id, issue);
      this.replaceIssues(cycleIssues);
      if (err instanceof RcloneError && err.isConnectivity) {
        this.update({ phase: 'offline', message: err.message, progress: null, checkingDetail: null });
      } else {
        this.update({ phase: 'error', message: errorMessage(err), progress: null, checkingDetail: null });
      }
    } finally {
      this.activeGates = null;
      signal.removeEventListener('abort', onAbortWake);
      clearInterval(poll);
      if (publishTimer) clearTimeout(publishTimer);
      void this.deps.rclone.deleteStats(group).catch(() => {});
    }
  }

  /**
   * Leave the local changes that may still be being written out of a cycle:
   * files changed since the last sync, in the last SETTLE_TIME. Taking them
   * out of all three maps means the plan doesn't touch them; they're noted for
   * a later cycle. The exclusion file is the exception: Alto writes it whole,
   * and every cycle applies it as it is. Returns the baseline without them.
   */
  private holdBackSettling(local: Listing, remote: Listing, baseline: Baseline): Baseline {
    const now = Date.now();
    const settling: string[] = [];
    for (const [path, item] of local) {
      if (item.isDir || path === EXCLUSION_FILE_NAME || Math.abs(now - item.mtime) >= SETTLE_TIME) continue;
      const synced = baseline.get(path);
      if (!synced || !matchesSnapshot(item, synced.isDir, synced.local)) settling.push(path);
    }
    if (settling.length === 0) return baseline;
    this.settling.push(...settling);
    const held = new Map(baseline);
    for (const path of settling) {
      local.delete(path);
      remote.delete(path);
      held.delete(path);
    }
    return held;
  }

  private isMassDeletion(side: Side, fileDeletions: number, totalFiles: number): boolean {
    return (
      fileDeletions >= MASS_DELETION_MIN &&
      fileDeletions > totalFiles * MASS_DELETION_FRACTION &&
      !this.allowMassDeletion.has(side)
    );
  }

  /**
   * The plan for just `scope`, from both sides' current state there. Null when
   * only a full cycle can judge it: the exclusion file changed, or the plan
   * deletes enough files for the mass-deletion guard.
   */
  private async planPaths(
    scope: string[],
    baseline: Baseline,
    tolerance: number | null,
    info: RemoteFsInfo,
  ): Promise<PlanAction[] | null> {
    if (scope.some((p) => p === '' || p === EXCLUSION_FILE_NAME)) return null;
    const inScope = (path: string) => scope.some((p) => isWithin(path, p));
    const local: Listing = new Map();
    const remote: Listing = new Map();
    for (const path of scope) {
      let listings: [Listing, Listing];
      try {
        listings = await Promise.all([this.listSubtree('local', path), this.listSubtree('remote', path)]);
      } catch (err) {
        // The remote folder itself is gone: a full cycle knows what to do.
        if (err instanceof RcloneError && err.isDirNotFound) return null;
        throw err;
      }
      for (const [p, item] of listings[0]) local.set(p, item);
      for (const [p, item] of listings[1]) remote.set(p, item);
    }
    this.checkCancelled();
    const scopedBaseline: Baseline = new Map();
    for (const [path, entry] of baseline) {
      if (inScope(path)) scopedBaseline.set(path, entry);
    }
    const narrowBaseline = this.holdBackSettling(local, remote, scopedBaseline);
    const { actions } = planSync({
      local,
      remote,
      baseline: narrowBaseline,
      exclusions: await this.readExclusions(),
      mtimeTolerance: tolerance,
      remoteCaseInsensitive: info.caseInsensitive,
      only: scope,
    });
    const totalFiles = countBaselineFiles(baseline) - (baseline.get(EXCLUSION_FILE_NAME)?.isDir === false ? 1 : 0);
    for (const side of ['local', 'remote'] as const) {
      const fileDeletions = deletionsOn(actions, side).filter((a) => !a.expected.isDir).length;
      if (this.isMassDeletion(side, fileDeletions, totalFiles)) return null;
    }
    return actions;
  }

  /** Apply a plan for `scope`: issues elsewhere stay as they are. */
  private async runNarrowCycle(scope: string[], actions: PlanAction[], info: RemoteFsInfo, now: number): Promise<void> {
    const cycleIssues = new Map<string, SyncIssue>();
    for (const [id, issue] of this.issues) {
      if (issue.kind === 'mass-deletion' || !scope.some((p) => isWithin(issue.path, p))) cycleIssues.set(id, issue);
    }
    const pushError = (path: string, message: string) =>
      this.addIssue({ id: errorIssueId(path, message), kind: 'error', path, message, detectedAt: now }, cycleIssues);
    await this.execute(actions, info, cycleIssues, pushError);
    this.replaceIssues(cycleIssues);
    this.update({ phase: 'idle', message: null, progress: null });
  }

  private replaceIssues(next: Map<string, SyncIssue>): void {
    this.issues.clear();
    for (const [id, issue] of next) this.issues.set(id, issue);
  }

  private async ensureRemoteRoot(): Promise<void> {
    if (this.record.remotePath === '') return;
    await this.deps.rclone.mkdir(`${this.record.remote}:`, this.record.remotePath, {
      signal: this.signal,
    });
  }

  // --- execution -----------------------------------------------------------

  private async execute(
    actions: PlanAction[],
    info: RemoteFsInfo,
    issues: Map<string, SyncIssue>,
    pushError: (path: string, message: string) => void,
  ): Promise<void> {
    const signal = this.signal;
    const group = `alto-folder-${this.id}`;
    let totalTransfers = 0;
    let bytesTotal = 0;
    for (const a of actions) {
      if (a.type === 'mkdir' || a.type === 'copy' || a.type === 'delete' || a.type === 'verify' || a.type === 'replace') {
        totalTransfers++;
        if (a.type === 'copy' && a.source.size > 0) bytesTotal += a.source.size;
      }
    }
    const progress: FolderProgress = {
      done: 0,
      total: totalTransfers,
      current: [],
      bytesDone: 0,
      bytesTotal,
      speed: 0,
      etaSeconds: null,
      startedAt: Date.now(),
    };
    // Once paused or stopped, the folder shows that while the transfers wind down.
    const publish = () => {
      if (totalTransfers > 0 && !signal.aborted) {
        this.update({ phase: 'syncing', progress: { ...progress }, checkingDetail: null });
      }
    };
    const begin = (op: TransferOp, path: string) => {
      progress.current = [...progress.current, { op, path }];
      publish();
    };
    const end = (path: string) => {
      progress.current = progress.current.filter((c) => c.path !== path);
      progress.done += 1;
      publish();
    };
    publish();

    let completedBytes = 0;
    const etaEstimator = createEtaEstimator();
    const pollStats = () => {
      void this.deps.rclone
        .stats(group)
        .then((stats) => {
          const now = Date.now();
          const bytesDone = Math.max(completedBytes, Math.min(stats.bytes, progress.bytesTotal || stats.bytes));
          const activeSpeed = (stats.transferring ?? []).reduce(
            (sum, item) => sum + (item.speed || item.speedAvg || 0),
            0,
          );
          const { speed, etaSeconds } = etaEstimator.update({
            now,
            startedAt: progress.startedAt ?? now,
            bytesDone,
            bytesTotal: progress.bytesTotal,
            itemsDone: progress.done,
            itemsTotal: progress.total,
            activeSpeed,
            statsSpeed: stats.speed,
          });
          progress.speed = speed;
          progress.bytesDone = bytesDone;
          progress.etaSeconds = etaSeconds;
          publish();
        })
        .catch(() => {});
    };
    const initialPoll = setTimeout(pollStats, 250);
    const poll = setInterval(pollStats, 1_000);

    const concurrency = Math.max(1, this.deps.concurrency);
    const { gate, smallGate, largeGate } = this.deps.sharedGates ?? createSharedTransferGates(concurrency);
    if (!this.deps.sharedGates) this.activeGates = { gate, smallGate, largeGate };
    const guarded = async (path: string, op: TransferOp, fn: () => Promise<void>) => {
      if (signal.aborted) return;
      begin(op, path);
      try {
        await fn();
        gate.onSuccess();
        smallGate.onSuccess();
        largeGate.onSuccess();
      } catch (err) {
        if (signal.aborted) return;
        if (isRateLimit(err)) {
          gate.onRateLimit();
          smallGate.onRateLimit();
          largeGate.onRateLimit();
          this.needsResync = true;
        } else if (isTransient(err)) {
          this.needsResync = true;
        } else {
          pushError(path, errorMessage(err));
        }
      } finally {
        end(path);
      }
    };

    try {
      // 1. Bookkeeping and problems that need no transfers.
      for (const a of actions) {
        if (a.type === 'record') this.setBaseline(a.path, baselineEntry(a.local, a.remote));
        else if (a.type === 'forget') this.setBaseline(a.path, null);
        else if (a.type === 'error') pushError(a.path, a.message);
        else if (a.type === 'conflict') {
          this.addIssue(
            {
              id: conflictIssueId(a.path),
              kind: 'conflict',
              path: a.path,
              reason: a.reason,
              local: a.local,
              remote: a.remote,
              detectedAt: Date.now(),
            },
            issues,
          );
        }
      }

      // 2. Folders, parents first.
      const mkdirs = actions
        .filter((a): a is Extract<PlanAction, { type: 'mkdir' }> => a.type === 'mkdir')
        .sort((a, b) => depth(a.path) - depth(b.path));
      const mkdirsByDepth = new Map<number, Extract<PlanAction, { type: 'mkdir' }>[]>();
      for (const a of mkdirs) {
        const d = depth(a.path);
        const bucket = mkdirsByDepth.get(d);
        if (bucket) bucket.push(a);
        else mkdirsByDepth.set(d, [a]);
      }
      for (const level of mkdirsByDepth.values()) {
        await runPool(
          level,
          concurrency,
          signal,
          (a) =>
            guarded(a.path, a.side === 'local' ? 'mkdir-local' : 'mkdir-remote', async () => {
              await this.deps.rclone.mkdir(this.fs(a.side), a.path, { signal });
              const [l, r] = await Promise.all([this.statSide('local', a.path), this.statSide('remote', a.path)]);
              if (l?.isDir && r?.isDir) this.setBaseline(a.path, baselineEntry(l, r));
            }),
          gate,
        );
      }
      // File replaced by a folder on the other side: swap before filling it.
      for (const a of actions) {
        if (a.type !== 'replace' || !a.source.isDir) continue;
        await guarded(a.path, a.side === 'local' ? 'mkdir-local' : 'mkdir-remote', async () => {
          const current = await this.statSide(a.side, a.path);
          if (!sameState(current, a.expected)) {
            this.needsResync = true;
            return;
          }
          await this.deleteFile(a.side, a.path);
          await this.deps.rclone.mkdir(this.fs(a.side), a.path, { signal });
          const [l, r] = await Promise.all([this.statSide('local', a.path), this.statSide('remote', a.path)]);
          if (l?.isDir && r?.isDir) this.setBaseline(a.path, baselineEntry(l, r));
        });
      }
      await this.flushBaseline();
      this.checkCancelled();

      // 3. Same-sized files changed on both sides: compare contents.
      const verifies = actions.filter((a): a is Extract<PlanAction, { type: 'verify' }> => a.type === 'verify');
      await runPool(
        verifies,
        concurrency,
        signal,
        (a) =>
          guarded(a.path, 'verify', async () => {
            const same = await this.sameContents(a.path, info);
            if (same) {
              this.setBaseline(a.path, baselineEntry(a.local, a.remote));
            } else {
              this.addIssue(
                {
                  id: conflictIssueId(a.path),
                  kind: 'conflict',
                  path: a.path,
                  reason: a.reason,
                  local: a.local,
                  remote: a.remote,
                  detectedAt: Date.now(),
                },
                issues,
              );
            }
          }),
        gate,
      );

      // 4. File transfers.
      const copies = interleaveCopies(
        actions.filter((a): a is Extract<PlanAction, { type: 'copy' }> => a.type === 'copy'),
      );
      const skipNewRemoteStat = copies.length >= 100;
      await runCopyPool(
        copies,
        concurrency,
        signal,
        (a) =>
          guarded(a.path, a.from === 'local' ? 'upload' : 'download', async () => {
            const target = otherSide(a.from);
            // Re-check the target right before writing: if it changed since we
            // listed it (another client, or the user), don't overwrite it —
            // the next cycle will see both changes and raise a conflict.
            // For large batches of brand-new uploads, skip the extra remote stat
            // to cut API quota pressure by a third.
            if (!(skipNewRemoteStat && a.from === 'local' && a.expectedTarget === null)) {
              const current = await this.statSide(target, a.path);
              if (!sameState(current, a.expectedTarget)) {
                this.needsResync = true;
                return;
              }
            }
            try {
              await this.deps.rclone.copyFile(this.fs(a.from), a.path, this.fs(target), a.path, {
                signal,
                group,
              });
            } catch (err) {
              if (a.from === 'local') await this.notePartialUpload(a.path, a.expectedTarget);
              throw err;
            }
            const after = await this.statSide(target, a.path);
            if (!after) throw new Error("The copied file couldn't be found afterwards.");
            completedBytes += Math.max(0, a.source.size);
            progress.bytesDone = Math.max(progress.bytesDone, completedBytes);
            this.setBaseline(
              a.path,
              a.from === 'local' ? baselineEntry(a.source, after) : baselineEntry(after, a.source),
            );
          }),
        smallGate,
        largeGate,
      );
      await this.flushBaseline();
      this.checkCancelled();

      // 5. File deletions.
      const fileDeletes = actions.filter(
        (a): a is Extract<PlanAction, { type: 'delete' }> => a.type === 'delete' && !a.expected.isDir,
      );
      await runPool(
        fileDeletes,
        concurrency,
        signal,
        (a) =>
          guarded(a.path, a.side === 'local' ? 'delete-local' : 'delete-remote', async () => {
            const current = await this.statSide(a.side, a.path);
            if (current === null) {
              this.setBaseline(a.path, null);
              return;
            }
            // Modified since listing: an edit beats a deletion, retry next cycle.
            if (!sameState(current, a.expected)) {
              this.needsResync = true;
              return;
            }
            await this.deleteFile(a.side, a.path);
            this.setBaseline(a.path, null);
          }),
        gate,
      );
      await this.flushBaseline();
      this.checkCancelled();

      // 6. Folders deleted with everything in them, each in one step: to the
      // trash in one piece here, in one purge on the server. Not if anything
      // inside changed or appeared since the listing: an edit beats a deletion,
      // and the next cycle keeps what's new.
      const folderDeletions = actions.filter(
        (a): a is Extract<PlanAction, { type: 'delete' }> => a.type === 'delete' && a.expected.isDir,
      );
      for (const a of folderDeletions) {
        await guarded(a.path, a.side === 'local' ? 'delete-local' : 'delete-remote', async () => {
          const forget = () => {
            this.setBaseline(a.path, null);
            for (const item of a.contents ?? []) this.setBaseline(item.path, null);
          };
          const current = await this.statSide(a.side, a.path);
          if (current === null) {
            forget();
            return;
          }
          if (!current.isDir || !(await this.holdsOnly(a.side, a.path, a.contents ?? []))) {
            this.needsResync = true;
            return;
          }
          await this.deleteTree(a.side, a.path, current);
          forget();
        });
      }
      await this.flushBaseline();
      this.checkCancelled();

      // 7. Folder replaced by a file on the other side (its contents are gone by now).
      for (const a of actions) {
        if (a.type !== 'replace' || a.source.isDir) continue;
        const from = otherSide(a.side);
        await guarded(a.path, from === 'local' ? 'upload' : 'download', async () => {
          const current = await this.statSide(a.side, a.path);
          if (!current?.isDir) {
            this.needsResync = true;
            return;
          }
          await this.deps.rclone.rmdir(this.fs(a.side), a.path, { signal });
          await this.deps.rclone.copyFile(this.fs(from), a.path, this.fs(a.side), a.path, { signal, group });
          const after = await this.statSide(a.side, a.path);
          if (!after) throw new Error("The copied file couldn't be found afterwards.");
          this.setBaseline(a.path, from === 'local' ? baselineEntry(a.source, after) : baselineEntry(after, a.source));
        });
      }
      await this.flushBaseline();
    } finally {
      this.activeGates = null;
      clearInterval(poll);
      void this.deps.rclone.deleteStats(group).catch(() => {});
    }
  }

  /**
   * An upload that stopped part way (paused, quit, a lost connection) leaves
   * part of the file on servers that write in place, such as WebDAV
   * servers. Record that partial file as what this side last saw there, so the
   * next cycle uploads the file again instead of finding a conflict.
   */
  private async notePartialUpload(path: string, expected: ItemState | null): Promise<void> {
    // Not with the cycle's signal: pausing or quitting aborted it.
    const look = async () => {
      const item = await this.deps.rclone.stat(this.remoteFs, path, { noMimeType: true }).catch(() => null);
      return item && !item.IsDir ? toItemState(item) : null;
    };
    let partial = await look();
    for (let i = 1; partial && i < PARTIAL_SETTLE_CHECKS; i++) {
      await new Promise((resolve) => setTimeout(resolve, PARTIAL_SETTLE_INTERVAL));
      const again = await look();
      if (sameState(again, partial)) break;
      partial = again;
    }
    if (!partial || sameState(partial, expected)) return;
    const previous = this.baseline?.get(path);
    this.setBaseline(path, {
      isDir: false,
      local: previous && !previous.isDir ? previous.local : CHANGED,
      remote: { size: partial.size, mtime: partial.mtime },
    });
  }

  /** Delete one file. Local files go to the trash when the platform supports it. */
  private async deleteFile(side: Side, path: string): Promise<void> {
    const localFs = this.deps.platform.localFs;
    if (side === 'local' && localFs.trash) {
      await localFs.trash(joinPath(this.record.localPath, path));
      return;
    }
    await this.deps.rclone.deleteFile(this.fs(side), path, { signal: this.signal });
  }

  /** Whether a folder still holds exactly the items listed, unchanged. */
  private async holdsOnly(side: Side, path: string, expected: DeletedItem[]): Promise<boolean> {
    const items = await this.deps.rclone.list(
      this.fs(side),
      path,
      { recurse: true, noMimeType: true },
      { signal: this.signal },
    );
    if (items.length !== expected.length) return false;
    const listed = new Map(items.map((item) => [item.Path, toItemState(item)]));
    return expected.every((e) => sameState(listed.get(e.path) ?? null, e.expected));
  }

  /** Delete an item and everything inside it: a local folder goes to the trash in one piece. */
  private async deleteTree(side: Side, path: string, item: ItemState): Promise<void> {
    const signal = this.signal;
    const localFs = this.deps.platform.localFs;
    if (!item.isDir) return this.deleteFile(side, path);
    if (side === 'local' && localFs.trash) {
      await localFs.trash(joinPath(this.record.localPath, path));
      return;
    }
    await this.deps.rclone.purge(this.fs(side), path, { signal });
  }

  private async sameContents(path: string, info: RemoteFsInfo): Promise<boolean> {
    const signal = this.signal;
    const preferred = ['md5', 'sha1', 'sha256', 'crc32', 'quickxor', 'dropbox'];
    const native = preferred.find((h) => info.hashes.includes(h)) ?? info.hashes[0];
    const hashType = native ?? 'md5';
    const [localHash, remoteHash] = await Promise.all([
      this.deps.rclone.hashFile(this.localFs, path, hashType, { signal }),
      this.deps.rclone.hashFile(this.remoteFs, path, hashType, { signal, download: !native }),
    ]);
    return localHash !== '' && localHash.toLowerCase() === remoteHash.toLowerCase();
  }

  // --- conflicts -----------------------------------------------------------

  /** Current state of both sides of a path. */
  inspect(path: string): Promise<{ local: ItemState | null; remote: ItemState | null }> {
    return this.withLock(async () => {
      const [local, remote] = await Promise.all([this.statSide('local', path), this.statSide('remote', path)]);
      return { local, remote };
    });
  }

  /** Apply the user's decision for a conflicted path. */
  resolveConflict(path: string, choice: ConflictChoice): Promise<ConflictResolution> {
    return this.withLock(async () => {
      await this.loadBaseline();
      const signal = this.signal;
      const [l, r] = await Promise.all([this.statSide('local', path), this.statSide('remote', path)]);
      let result: ConflictResolution;

      const copy = async (from: Side, src: string, dst = src) => {
        await this.deps.rclone.copyFile(this.fs(from), src, this.fs(otherSide(from)), dst, {
          signal,
        });
      };
      const recordFromStat = async (p: string) => {
        const [ls, rs] = await Promise.all([this.statSide('local', p), this.statSide('remote', p)]);
        this.setBaseline(p, ls && rs ? baselineEntry(ls, rs) : null);
      };
      const replace = async (from: Side, src: ItemState, dst: ItemState | null) => {
        const target = otherSide(from);
        if (dst && dst.isDir !== src.isDir) await this.deleteTree(target, path, dst);
        if (src.isDir) await this.deps.rclone.mkdir(this.fs(target), path, { signal });
        else await copy(from, path);
        await recordFromStat(path);
      };

      if (!l && !r) {
        this.setBaseline(path, null);
        result = { outcome: 'gone' };
      } else if (l && !r) {
        await replace('local', l, null);
        result = { outcome: 'local-only' };
      } else if (!l && r) {
        await replace('remote', r, null);
        result = { outcome: 'remote-only' };
      } else if (choice === 'local') {
        await replace('local', l!, r);
        result = { outcome: 'resolved' };
      } else if (choice === 'remote') {
        await replace('remote', r!, l);
        result = { outcome: 'resolved' };
      } else {
        if (l!.isDir || r!.isDir) throw new Error('Only files can be kept side by side.');
        const copyName = await this.conflictCopyName(path);
        await this.deps.rclone.moveFile(this.localFs, path, this.localFs, copyName, { signal });
        await copy('remote', path);
        await copy('local', copyName);
        await Promise.all([recordFromStat(path), recordFromStat(copyName)]);
        result = { outcome: 'resolved', conflictCopy: copyName };
      }

      await this.flushBaseline();
      this.issues.delete(conflictIssueId(path));
      this.needsResync = true;
      this.update({});
      return result;
    });
  }

  private async conflictCopyName(path: string): Promise<string> {
    const dir = parentPath(path);
    const [stem, ext] = splitExtension(baseName(path));
    const d = new Date();
    const pad = (n: number) => String(n).padStart(2, '0');
    const stamp = `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())} ${pad(d.getHours())}${pad(d.getMinutes())}${pad(d.getSeconds())}`;
    const host = this.deps.platform.hostName || 'local';
    for (let i = 1; ; i++) {
      const suffix = i === 1 ? '' : ` ${i}`;
      const name = `${stem} (conflicted copy from ${host} ${stamp}${suffix})${ext}`;
      const candidate = joinPath(dir, name);
      const [ls, rs] = await Promise.all([this.statSide('local', candidate), this.statSide('remote', candidate)]);
      if (!ls && !rs) return candidate;
    }
  }

  /**
   * Answer the mass-deletion guard: `delete` lets the deletions through on the
   * next cycle, `restore` copies the items back to the side they vanished from.
   */
  resolveMassDeletion(side: Side, choice: 'delete' | 'restore'): Promise<void> {
    return this.withLock(async () => {
      if (choice === 'delete') {
        this.allowMassDeletion.add(side);
      } else {
        await this.loadBaseline();
        for (const path of this.heldDeletions.get(side) ?? []) this.setBaseline(path, null);
        await this.flushBaseline();
      }
      this.heldDeletions.delete(side);
      this.issues.delete(massDeletionIssueId(side));
      this.needsResync = true;
      this.update({});
    });
  }

  // --- lifecycle -----------------------------------------------------------

  setPaused(paused: boolean): void {
    this.record.paused = paused;
    if (paused) {
      this.abort.abort();
      this.abort = new AbortController();
    }
    // Resuming checks the folder right away (Alto.setFolderPaused), so it shows that until the check reports.
    this.update({ phase: paused ? 'paused' : 'checking', progress: null });
  }

  /** Cancel any running work, resolving once it has stopped. */
  cancel(): Promise<void> {
    this.abort.abort();
    this.abort = new AbortController();
    return this.lock.then(() => {});
  }

  /** Stop syncing for good and forget the sync state. */
  async destroy(): Promise<void> {
    this.destroyed = true;
    this.abort.abort();
    await this.lock.catch(() => {});
    await this.deps.storage.deleteBaseline(this.id);
  }
}

const SMALL_FILE_BYTES = 262_144; // 256 KiB
const LARGE_FILE_BYTES = 1_048_576; // 1 MiB
const SMALL_PER_LARGE = 3;

/**
 * Dual-lane copy scheduler: runs tiny files (< 256 KiB) with higher concurrency
 * (up to 12 in parallel) to hide network round-trip latency while capping
 * larger files (>= 256 KiB) at 4 in parallel so 8 GB RAM and disk stay smooth.
 */
async function runCopyPool<T extends { source: { size: number } }>(
  copies: readonly T[],
  concurrency: number,
  signal: AbortSignal,
  fn: (item: T) => Promise<void>,
  smallGate: AdaptiveGate,
  largeGate: AdaptiveGate,
): Promise<void> {
  if (copies.length === 0 || signal.aborted) return;
  const small: T[] = [];
  const regular: T[] = [];
  for (const c of copies) {
    if (c.source.size < SMALL_FILE_BYTES) small.push(c);
    else regular.push(c);
  }
  const smallLimit = Math.max(1, Math.min(12, concurrency));
  const largeLimit = Math.min(concurrency, 4);
  if (small.length > 0 && regular.length > 0) {
    await Promise.all([
      runPool(small, smallLimit, signal, fn, smallGate),
      runPool(regular, largeLimit, signal, fn, largeGate),
    ]);
  } else if (small.length > 0) {
    await runPool(small, smallLimit, signal, fn, smallGate);
  } else {
    await runPool(regular, largeLimit, signal, fn, largeGate);
  }
}

/**
 * Mix large (>= 1 MiB) and small (< 1 MiB) file transfers so workers don't
 * get stuck on tens of thousands of tiny files while bandwidth sits idle.
 * O(N) with no sorting overhead on 2M+ item lists.
 */
export function interleaveCopies<T extends { source: { size: number } }>(copies: readonly T[]): T[] {
  const large: T[] = [];
  const small: T[] = [];
  for (const c of copies) {
    if (c.source.size >= LARGE_FILE_BYTES) large.push(c);
    else small.push(c);
  }
  if (large.length === 0 || small.length === 0) return copies as T[];
  const out: T[] = [];
  let li = 0;
  let si = 0;
  while (li < large.length || si < small.length) {
    if (li < large.length) out.push(large[li++]!);
    for (let k = 0; k < SMALL_PER_LARGE && si < small.length; k++) {
      out.push(small[si++]!);
    }
  }
  return out;
}

/**
 * Two-factor ETA estimator combining learned network bandwidth (for bytes) and
 * per-file API/request overhead (for item count), so tiny-file batches do not
 * extrapolate to absurdly long times for remaining GBs and large files do not
 * hide remaining item overhead.
 */
export function createEtaEstimator() {
  const samples: Array<{ at: number; bytes: number; done: number }> = [];
  let bandwidthEma: number | null = null;
  let smoothedEta: number | null = null;
  let lastBytes = 0;
  let lastAt = 0;

  return {
    update(input: {
      now: number;
      startedAt: number;
      bytesDone: number;
      bytesTotal: number;
      itemsDone: number;
      itemsTotal: number;
      activeSpeed: number;
      statsSpeed: number;
    }): { speed: number; etaSeconds: number | null } {
      const { now, startedAt, bytesDone, bytesTotal, itemsDone, itemsTotal, activeSpeed, statsSpeed } = input;
      samples.push({ at: now, bytes: bytesDone, done: itemsDone });
      while (samples.length > 1 && now - samples[0]!.at > 60_000) samples.shift();

      const first = samples[0]!;
      const elapsed = (now - first.at) / 1000;
      const windowBytes = Math.max(0, bytesDone - first.bytes);
      const windowItems = Math.max(0, itemsDone - first.done);
      const windowBytesPerSec = elapsed >= 3 ? windowBytes / elapsed : 0;
      const windowItemsPerSec = elapsed >= 3 ? windowItems / elapsed : 0;

      const speed = activeSpeed > 0 ? activeSpeed : statsSpeed > 0 ? statsSpeed : windowBytesPerSec;

      const dt = lastAt > 0 ? (now - lastAt) / 1000 : 0;
      const deltaBytes = dt > 0 ? Math.max(0, bytesDone - lastBytes) : 0;
      const tickRate = dt >= 0.5 ? deltaBytes / dt : 0;
      lastBytes = bytesDone;
      lastAt = now;

      if (activeSpeed >= 256 * 1024 || tickRate >= 512 * 1024) {
        const bwSample = Math.max(activeSpeed, tickRate);
        bandwidthEma = bandwidthEma === null ? bwSample : bandwidthEma * 0.85 + bwSample * 0.15;
      }

      const sessionElapsed = (now - startedAt) / 1000;
      const sessionBytesPerSec = sessionElapsed >= 5 && bytesDone > 0 ? bytesDone / sessionElapsed : 0;
      const effectiveBandwidth = bandwidthEma ?? (sessionBytesPerSec || windowBytesPerSec || speed);

      const sessionSecPerFile =
        sessionElapsed >= 10 && itemsDone >= 5
          ? Math.max(0, sessionElapsed - (effectiveBandwidth > 0 ? bytesDone / effectiveBandwidth : 0)) / itemsDone
          : 0;
      const windowSecPerFile =
        elapsed >= 10 && windowItems >= 3
          ? Math.max(0, elapsed - (effectiveBandwidth > 0 ? windowBytes / effectiveBandwidth : 0)) / windowItems
          : 0;
      const secPerFile =
        sessionSecPerFile > 0 && windowSecPerFile > 0
          ? sessionSecPerFile * 0.7 + windowSecPerFile * 0.3
          : sessionSecPerFile || windowSecPerFile;

      const remainingBytes = Math.max(0, bytesTotal - bytesDone);
      const remainingItems = Math.max(0, itemsTotal - itemsDone);
      const bytesEta = remainingBytes > 0 && effectiveBandwidth > 0 ? remainingBytes / effectiveBandwidth : 0;
      const filesEta = remainingItems > 0 && secPerFile > 0 ? remainingItems * secPerFile : 0;
      let rawEta = bytesEta + filesEta;

      if (rawEta <= 0 && remainingItems > 0 && windowItemsPerSec > 0) {
        rawEta = remainingItems / windowItemsPerSec;
      }

      if (rawEta >= 1 && Number.isFinite(rawEta)) {
        smoothedEta = smoothedEta === null ? rawEta : smoothedEta * 0.9 + rawEta * 0.1;
        return { speed, etaSeconds: Math.round(smoothedEta) };
      }
      return { speed, etaSeconds: null };
    },
  };
}
