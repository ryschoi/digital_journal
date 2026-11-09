import { useSyncExternalStore } from 'react';

import { syncEngine } from '../sync/syncEngine';
import { forgetDecrypted, listJournal } from './posts';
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
      forgetDecrypted();
    }
  };
}

const snapshot = () => current;

/**
 * Adds a just-made collection to the shared journal straight away, once it's been written, rather than waiting for the
 * reload that the write sets off (see `forgetCollection`), so its screen can open on it at once. It's the newest, so first.
 */
export function rememberCollection(collection: Collection) {
  if (!current || current.collections.some((c) => c.id === collection.id)) return;
  current = { ...current, collections: [collection, ...current.collections] };
  listeners.forEach((l) => l());
}

/**
 * Drops a collection from the shared journal straight away, once its deletion's been written, rather than waiting for the
 * reload that the write sets off (which decrypts everything again, photos and all, and takes a moment). That reload then
 * agrees with it. Any older load still on its way is already ignored when it lands.
 */
export function forgetCollection(id: string) {
  if (!current) return;
  current = { ...current, collections: current.collections.filter((c) => c.id !== id) };
  listeners.forEach((l) => l());
}

/** Decrypted posts and collections from the local store, newest first. Reloads on local writes and on sync pulls. */
export function useJournal() {
  const journal = useSyncExternalStore(subscribe, snapshot);
  return { posts: journal?.posts ?? [], collections: journal?.collections ?? [], loading: journal === null };
}

/** Decrypted posts from the local store, newest first. */
export const usePosts = useJournal;
