import NetInfo from '@react-native-community/netinfo';
import { AppState } from 'react-native';

import { localStore } from '../db/localStore';
import type { LocalEntry } from '../db/types';
import { supabase } from '../lib/supabase';
import { fromRemote, shouldApplyRemote, toRemote, type RemoteEntry } from './merge';

/**
 * Offline-first sync
 * ------------------
 * The local store is the source of truth for the UI. Every write goes to the local
 * store with `dirty = true`, and the engine then:
 *   1. push: upserts dirty rows to Supabase and clears the flag
 *   2. pull: fetches rows changed on the server since the last cursor and merges them
 * A sync runs on start, after local writes (debounced), on reconnect, when the app
 * comes to the foreground, and on a timer. Everything it moves is ciphertext.
 */

export type SyncStatus = {
  state: 'idle' | 'syncing' | 'offline' | 'error';
  pending: number;
  lastSyncedAt: number | null;
  error?: string;
};

const CURSOR_KEY = 'sync.cursor';
/** Rows listed per page while pulling: just ids and times, so a page is small however big the entries are. */
const PAGE_SIZE = 500;
/*
 * Entries carry their photos inside the ciphertext (up to MAX_PHOTOS, about half a megabyte each), so one can be several
 * megabytes. Moving many at once runs past the server's statement timeout, so both directions go a few at a time.
 */
/** Entries fetched in one request while pulling; halved (down to one) when the server times out. */
const FETCH_BATCH = 8;
/** Pushes stop adding entries to a request at this many characters of ciphertext, or this many entries. */
const PUSH_MAX_CHARS = 3_000_000;
const PUSH_MAX_ROWS = 50;
/** Postgres's code for a statement cancelled by statement_timeout. */
const STATEMENT_TIMEOUT = '57014';
// Re-read a small window before the cursor so rows whose transactions committed
// out of order aren't missed. Merging is idempotent, so the overlap is harmless.
const CURSOR_OVERLAP_MS = 5_000;
const INTERVAL_MS = 60_000;

let status: SyncStatus = { state: 'idle', pending: 0, lastSyncedAt: null };
const statusListeners = new Set<(s: SyncStatus) => void>();
const changeListeners = new Set<() => void>();

let running: Promise<void> | null = null;
let rerunRequested = false;
let debounceTimer: ReturnType<typeof setTimeout> | null = null;
let teardown: (() => void) | null = null;
let online = true;

function setStatus(patch: Partial<SyncStatus>) {
  status = { ...status, ...patch };
  statusListeners.forEach((l) => l(status));
}

async function refreshPending() {
  setStatus({ pending: await localStore.countDirty() });
}

/** Splits dirty entries into requests that stay well under the server's limits. */
function pushBatches(dirty: LocalEntry[]): LocalEntry[][] {
  const batches: LocalEntry[][] = [];
  let batch: LocalEntry[] = [];
  let chars = 0;
  for (const e of dirty) {
    if (batch.length && (chars + e.ciphertext.length > PUSH_MAX_CHARS || batch.length >= PUSH_MAX_ROWS)) {
      batches.push(batch);
      batch = [];
      chars = 0;
    }
    batch.push(e);
    chars += e.ciphertext.length;
  }
  if (batch.length) batches.push(batch);
  return batches;
}

async function push() {
  for (const batch of pushBatches(await localStore.listDirty())) {
    const { error } = await supabase.from('entries').upsert(batch.map(toRemote), { onConflict: 'id' });
    if (error) throw error;
    for (const e of batch) await localStore.markClean(e.id, e.updatedAt);
  }
}

type RemoteStamp = Omit<RemoteEntry, 'ciphertext'>;

const isTimeout = (error: { code?: string } | null) => error?.code === STATEMENT_TIMEOUT;

/** How many entries a pull request asks for: shrinks when the server times out and stays small for later syncs. */
let fetchSize = FETCH_BATCH;
/** Times a request for a single entry is tried before the sync gives up for now. */
const SINGLE_TRIES = 3;

/**
 * Downloads the full rows for `ids` a few per request, handing each request's rows to `apply` as soon as they arrive, so a
 * sync that fails part-way keeps everything it got (the next one skips those, as they're no longer newer than this
 * device's copy). A request the server times out on is split in half, down to one entry at a time.
 */
async function fetchEntries(ids: string[], apply: (rows: RemoteEntry[]) => Promise<void>) {
  let singleFailures = 0;
  for (let i = 0; i < ids.length;) {
    const chunk = ids.slice(i, i + fetchSize);
    const { data, error } = await supabase
      .from('entries')
      .select('id, ciphertext, deleted, created_at, updated_at, server_updated_at')
      .in('id', chunk)
      .returns<RemoteEntry[]>();
    if (error) {
      if (isTimeout(error) && fetchSize > 1) {
        fetchSize = Math.max(1, Math.floor(fetchSize / 2));
        continue;
      }
      if (isTimeout(error) && ++singleFailures < SINGLE_TRIES) continue;
      throw error;
    }
    singleFailures = 0;
    await apply(data);
    i += chunk.length;
  }
}

/**
 * Two steps, so the size of the entries never matters: list what changed since the cursor (ids and times only), then fetch
 * in full just the entries this device needs. Entries are saved as they arrive and the cursor moves on after every page, so
 * a sync that fails part-way keeps what it got and carries on from there next time.
 */
async function pull(): Promise<void> {
  const stored = await localStore.getMeta(CURSOR_KEY);
  let since = stored ? new Date(Date.parse(stored) - CURSOR_OVERLAP_MS).toISOString() : null;
  let newest = stored;
  let changed = false;

  try {
    for (;;) {
      let query = supabase
        .from('entries')
        .select('id, deleted, created_at, updated_at, server_updated_at')
        .order('server_updated_at', { ascending: true })
        .limit(PAGE_SIZE);
      if (since) query = query.gt('server_updated_at', since);

      const { data, error } = await query.returns<RemoteStamp[]>();
      if (error) throw error;

      // Only what's newer than this device's copy (the same rule as shouldApplyRemote, decided before downloading).
      const needed: string[] = [];
      for (const row of data) {
        const stamp = fromRemote({ ...row, ciphertext: '' });
        if (shouldApplyRemote(await localStore.get(stamp.id), stamp)) needed.push(row.id);
      }

      await fetchEntries(needed, async (rows) => {
        for (const row of rows) {
          const remote = fromRemote(row);
          // Checked again with the full row, in case it changed here while downloading.
          if (shouldApplyRemote(await localStore.get(remote.id), remote)) {
            await localStore.upsert(remote);
            changed = true;
          }
        }
      });

      for (const row of data) {
        if (!newest || Date.parse(row.server_updated_at) > Date.parse(newest)) newest = row.server_updated_at;
      }
      if (newest) await localStore.setMeta(CURSOR_KEY, newest);

      if (data.length < PAGE_SIZE) break;
      since = data[data.length - 1].server_updated_at;
    }
  } finally {
    // Even when the sync fails part-way, show what did arrive.
    if (changed) changeListeners.forEach((l) => l());
  }
}

/**
 * Words for a failed sync. Supabase's errors are often plain objects ({ message, code, details, hint }) rather than
 * Errors, which String() turns into "[object Object]".
 */
function describeError(e: unknown): string {
  if (e && typeof e === 'object') {
    const { message, code, hint } = e as {
      message?: unknown;
      code?: unknown;
      hint?: unknown;
    };
    if (typeof message === 'string' && message) {
      return [message, typeof hint === 'string' && hint ? hint : null, code ? `(${String(code)})` : null]
        .filter(Boolean)
        .join(' ');
    }
    try {
      return JSON.stringify(e);
    } catch {
      // Falls through.
    }
  }
  return String(e);
}

async function runOnce() {
  if (!online) {
    setStatus({ state: 'offline' });
    await refreshPending();
    return;
  }
  setStatus({ state: 'syncing', error: undefined });
  try {
    await push();
    await pull();
    setStatus({ state: 'idle', lastSyncedAt: Date.now() });
  } catch (e) {
    const error = describeError(e);
    // Only the server's message and code: the rows themselves are never part of an error.
    if (__DEV__) console.warn('Sync failed:', error);
    setStatus({ state: 'error', error });
  } finally {
    await refreshPending();
  }
}

export const syncEngine = {
  /** Sync now. If a sync is already running, one more run is queued after it. */
  syncNow(): Promise<void> {
    if (running) {
      rerunRequested = true;
      return running;
    }
    running = (async () => {
      do {
        rerunRequested = false;
        await runOnce();
      } while (rerunRequested);
    })().finally(() => {
      running = null;
    });
    return running;
  },

  /** Call after a local write; batches rapid edits (e.g. typing) into one sync. */
  requestSync() {
    void refreshPending();
    // Only sync while the engine is running (signed in, not local-only mode).
    if (!teardown) return;
    if (debounceTimer) clearTimeout(debounceTimer);
    debounceTimer = setTimeout(() => void syncEngine.syncNow(), 1_500);
  },

  start() {
    if (teardown) return;
    const unsubscribeNet = NetInfo.addEventListener((s) => {
      const wasOnline = online;
      online = s.isConnected !== false;
      if (online && !wasOnline) void syncEngine.syncNow();
      if (!online) setStatus({ state: 'offline' });
    });
    const appState = AppState.addEventListener('change', (s) => {
      if (s === 'active') void syncEngine.syncNow();
    });
    const timer = setInterval(() => void syncEngine.syncNow(), INTERVAL_MS);
    teardown = () => {
      unsubscribeNet();
      appState.remove();
      clearInterval(timer);
      if (debounceTimer) clearTimeout(debounceTimer);
    };
    void syncEngine.syncNow();
  },

  stop() {
    teardown?.();
    teardown = null;
  },

  getStatus: () => status,

  subscribeStatus(listener: (s: SyncStatus) => void) {
    statusListeners.add(listener);
    return () => void statusListeners.delete(listener);
  },

  /** Fires when a pull changed local data, so screens can reload. */
  subscribeChanges(listener: () => void) {
    changeListeners.add(listener);
    return () => void changeListeners.delete(listener);
  },

  /** Notify screens that local data changed (used by the entries repository). */
  notifyLocalChange() {
    changeListeners.forEach((l) => l());
  },
};
