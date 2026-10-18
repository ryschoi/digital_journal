import NetInfo from '@react-native-community/netinfo';
import { AppState } from 'react-native';

import { localStore } from '../db/localStore';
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
const PAGE_SIZE = 500;
const PUSH_BATCH = 100;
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
  setStatus({ pending: (await localStore.listDirty()).length });
}

async function push() {
  const dirty = await localStore.listDirty();
  for (let i = 0; i < dirty.length; i += PUSH_BATCH) {
    const batch = dirty.slice(i, i + PUSH_BATCH);
    const { error } = await supabase.from('entries').upsert(batch.map(toRemote), { onConflict: 'id' });
    if (error) throw error;
    for (const e of batch) await localStore.markClean(e.id, e.updatedAt);
  }
}

async function pull(): Promise<boolean> {
  const stored = await localStore.getMeta(CURSOR_KEY);
  let since = stored ? new Date(Date.parse(stored) - CURSOR_OVERLAP_MS).toISOString() : null;
  let newest = stored;
  let changed = false;

  for (;;) {
    let query = supabase
      .from('entries')
      .select('id, ciphertext, deleted, created_at, updated_at, server_updated_at')
      .order('server_updated_at', { ascending: true })
      .limit(PAGE_SIZE);
    if (since) query = query.gt('server_updated_at', since);

    const { data, error } = await query.returns<RemoteEntry[]>();
    if (error) throw error;

    for (const row of data) {
      const remote = fromRemote(row);
      if (shouldApplyRemote(await localStore.get(remote.id), remote)) {
        await localStore.upsert(remote);
        changed = true;
      }
      if (!newest || Date.parse(row.server_updated_at) > Date.parse(newest)) newest = row.server_updated_at;
    }

    if (data.length < PAGE_SIZE) break;
    since = data[data.length - 1].server_updated_at;
  }

  if (newest) await localStore.setMeta(CURSOR_KEY, newest);
  return changed;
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
    const changed = await pull();
    setStatus({ state: 'idle', lastSyncedAt: Date.now() });
    if (changed) changeListeners.forEach((l) => l());
  } catch (e) {
    setStatus({ state: 'error', error: e instanceof Error ? e.message : String(e) });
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
