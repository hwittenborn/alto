import { errorText } from './rclone/client.ts';

export type HistoryKind =
  | 'upload'
  | 'download'
  /** Deleted here, after it was deleted on the server. */
  | 'delete-local'
  /** Deleted on the server, after it was deleted here. */
  | 'delete-remote'
  | 'conflict'
  | 'resolve'
  | 'error';

/** Something that happened to a file in a synced folder. */
export interface HistoryEvent {
  time: number;
  folderId: string;
  /** The folder's local path, so it still has a name once it's no longer synced. */
  folder: string;
  kind: HistoryKind;
  /** Relative to the folder: "" when all of it is meant. */
  path: string;
  /** In bytes, of what was uploaded or downloaded. */
  size?: number;
  /** How many items were inside a folder that was deleted in one step. */
  items?: number;
  /** An error's text, a conflict's `ConflictReason`, or how it was resolved (`HistoryResolution`). */
  detail?: string;
}

/** The version of a conflict that was kept, or how it had settled itself by then. */
export type HistoryResolution = 'local' | 'remote' | 'both' | 'gone' | 'local-only' | 'remote-only';

export interface HistoryEntry extends HistoryEvent {
  /** Higher for newer entries. */
  id: number;
}

export type HistoryFilter = 'deletions' | 'conflicts' | 'errors';

export const HISTORY_FILTERS: Record<HistoryFilter, HistoryKind[]> = {
  deletions: ['delete-local', 'delete-remote'],
  conflicts: ['conflict', 'resolve'],
  errors: ['error'],
};

export interface HistoryQuery {
  /** Only this folder. */
  folderId?: string;
  filter?: HistoryFilter;
  /** Only paths containing this. */
  search?: string;
  /** Only entries older than the one with this ID: the last one of the previous page. */
  before?: number;
  limit: number;
}

/** Where history is kept. Implementations drop old entries as new ones are added. */
export interface HistoryStorage {
  append(events: HistoryEvent[]): Promise<void>;
  /** Newest first. */
  page(query: HistoryQuery): Promise<HistoryEntry[]>;
  /** The conflicts and errors that are the last thing that happened to their path. */
  openProblems(folderId: string): Promise<Array<{ kind: HistoryKind; path: string }>>;
}

/** How long events are collected before they're written together. */
const WRITE_INTERVAL = 1000;

/** Records history in batches. It never gets in the way of syncing: what can't be recorded is only logged. */
export class History {
  private pending: HistoryEvent[] = [];
  private timer: ReturnType<typeof setTimeout> | undefined;

  constructor(
    private readonly storage: HistoryStorage | undefined,
    private readonly warn: (message: string) => void,
    private readonly onAdded: () => void,
  ) {}

  add(event: HistoryEvent): void {
    if (!this.storage) return;
    this.pending.push(event);
    this.timer ??= setTimeout(() => void this.flush(), WRITE_INTERVAL);
  }

  async flush(): Promise<void> {
    clearTimeout(this.timer);
    this.timer = undefined;
    const events = this.pending;
    if (events.length === 0) return;
    this.pending = [];
    try {
      await this.storage?.append(events);
      this.onAdded();
    } catch (err) {
      this.warn(`Unable to record history: ${errorText(err)}`);
    }
  }

  async page(query: HistoryQuery): Promise<HistoryEntry[]> {
    await this.flush();
    return (await this.storage?.page(query)) ?? [];
  }

  async openProblems(folderId: string): Promise<Array<{ kind: HistoryKind; path: string }>> {
    try {
      return (await this.storage?.openProblems(folderId)) ?? [];
    } catch (err) {
      this.warn(`Unable to read history: ${errorText(err)}`);
      return [];
    }
  }
}
