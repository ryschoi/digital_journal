import { useSyncExternalStore } from 'react';

import { syncEngine } from '../sync/syncEngine';
import { listJournal } from './posts';
import type { Collection, Post } from './types';

type Journal = { posts: Post[]; collections: Collection[] };

/**
 * One copy of the decrypted journal, shared by every screen that shows it (the pages, a collection's sheet), so posts are
 * decrypted once per change, not once per screen. Dropped once nothing shows it (say, on signing out).
 */
let current: Journal | null = null;
const listeners = new Set<() => void>();
let unsubscribe: (() => void) | null = null;
let loads = 0;

function load() {
  const n = ++loads;
  void listJournal().then((j) => {
    // A newer load has started since, or nothing's showing it any more.
    if (n !== loads || !unsubscribe) return;
    current = j;
    listeners.forEach((l) => l());
  });
}

function subscribe(listener: () => void) {
  listeners.add(listener);
  if (!unsubscribe) {
    unsubscribe = syncEngine.subscribeChanges(load);
    load();
  }
  return () => {
    listeners.delete(listener);
    if (listeners.size === 0) {
      unsubscribe?.();
      unsubscribe = null;
      current = null;
    }
  };
}

const snapshot = () => current;

/** Decrypted posts and collections from the local store, newest first. Reloads on local writes and on sync pulls. */
export function useJournal() {
  const journal = useSyncExternalStore(subscribe, snapshot);
  return { posts: journal?.posts ?? [], collections: journal?.collections ?? [], loading: journal === null };
}

/** Decrypted posts from the local store, newest first. */
export const usePosts = useJournal;
