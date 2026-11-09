// Web implementation backed by IndexedDB. (expo-sqlite's web support is still
// alpha and needs special COOP/COEP headers, so IndexedDB is the safer choice.)
import { openDB, type DBSchema, type IDBPDatabase } from 'idb';

import type { LocalEntry, LocalStore } from './types';

interface JournalDB extends DBSchema {
  entries: { key: string; value: LocalEntry };
  meta: { key: string; value: string };
}

let dbPromise: Promise<IDBPDatabase<JournalDB>> | null = null;

function db() {
  dbPromise ??= openDB<JournalDB>('journal', 1, {
    upgrade(d) {
      d.createObjectStore('entries', { keyPath: 'id' });
      d.createObjectStore('meta');
    },
  });
  return dbPromise;
}

export const localStore: LocalStore = {
  async upsert(e) {
    await (await db()).put('entries', e);
  },

  async get(id) {
    return (await (await db()).get('entries', id)) ?? null;
  },

  async listActive() {
    const all = await (await db()).getAll('entries');
    return all.filter((e) => !e.deleted).sort((a, b) => b.createdAt - a.createdAt);
  },

  async listActiveStamps() {
    return (await localStore.listActive()).map(({ id, createdAt, updatedAt }) => ({ id, createdAt, updatedAt }));
  },

  async getMany(ids) {
    const d = await db();
    const rows = await Promise.all(ids.map((id) => d.get('entries', id)));
    return rows.filter((r): r is LocalEntry => r !== undefined);
  },

  async countDirty() {
    return (await localStore.listDirty()).length;
  },

  async listDirty() {
    return (await (await db()).getAll('entries')).filter((e) => e.dirty);
  },

  async markClean(id, pushedUpdatedAt) {
    const tx = (await db()).transaction('entries', 'readwrite');
    const current = await tx.store.get(id);
    if (current && current.updatedAt === pushedUpdatedAt) {
      await tx.store.put({ ...current, dirty: false });
    }
    await tx.done;
  },

  async getMeta(key) {
    return (await (await db()).get('meta', key)) ?? null;
  },

  async setMeta(key, value) {
    await (await db()).put('meta', value, key);
  },

  async clear() {
    const d = await db();
    await Promise.all([d.clear('entries'), d.clear('meta')]);
  },
};
