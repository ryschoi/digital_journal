import * as SQLite from 'expo-sqlite';

import type { LocalEntry, LocalStore } from './types';

type Row = {
  id: string;
  ciphertext: string;
  created_at: number;
  updated_at: number;
  deleted: number;
  dirty: number;
};

const fromRow = (r: Row): LocalEntry => ({
  id: r.id,
  ciphertext: r.ciphertext,
  createdAt: r.created_at,
  updatedAt: r.updated_at,
  deleted: r.deleted === 1,
  dirty: r.dirty === 1,
});

let dbPromise: Promise<SQLite.SQLiteDatabase> | null = null;

/** How many ids go in one `getMany` statement. */
const GET_MANY_BATCH = 500;

function db(): Promise<SQLite.SQLiteDatabase> {
  dbPromise ??= (async () => {
    const d = await SQLite.openDatabaseAsync('journal.db');
    await d.execAsync(`
      PRAGMA journal_mode = WAL;
      CREATE TABLE IF NOT EXISTS entries (
        id TEXT PRIMARY KEY NOT NULL,
        ciphertext TEXT NOT NULL,
        created_at INTEGER NOT NULL,
        updated_at INTEGER NOT NULL,
        deleted INTEGER NOT NULL DEFAULT 0,
        dirty INTEGER NOT NULL DEFAULT 0
      );
      CREATE INDEX IF NOT EXISTS entries_dirty ON entries (dirty);
      CREATE TABLE IF NOT EXISTS meta (key TEXT PRIMARY KEY NOT NULL, value TEXT NOT NULL);
    `);
    return d;
  })();
  return dbPromise;
}

export const localStore: LocalStore = {
  async upsert(e) {
    await (await db()).runAsync(
      `INSERT INTO entries (id, ciphertext, created_at, updated_at, deleted, dirty)
       VALUES (?, ?, ?, ?, ?, ?)
       ON CONFLICT(id) DO UPDATE SET
         ciphertext = excluded.ciphertext,
         created_at = excluded.created_at,
         updated_at = excluded.updated_at,
         deleted = excluded.deleted,
         dirty = excluded.dirty`,
      e.id, e.ciphertext, e.createdAt, e.updatedAt, e.deleted ? 1 : 0, e.dirty ? 1 : 0,
    );
  },

  async get(id) {
    const row = await (await db()).getFirstAsync<Row>('SELECT * FROM entries WHERE id = ?', id);
    return row ? fromRow(row) : null;
  },

  async listActive() {
    const rows = await (await db()).getAllAsync<Row>(
      'SELECT * FROM entries WHERE deleted = 0 ORDER BY created_at DESC',
    );
    return rows.map(fromRow);
  },

  async listActiveStamps() {
    const rows = await (await db()).getAllAsync<{ id: string; created_at: number; updated_at: number }>(
      'SELECT id, created_at, updated_at FROM entries WHERE deleted = 0 ORDER BY created_at DESC',
    );
    return rows.map((r) => ({ id: r.id, createdAt: r.created_at, updatedAt: r.updated_at }));
  },

  async getMany(ids) {
    const d = await db();
    const out: LocalEntry[] = [];
    // SQLite caps how many values one statement can take.
    for (let i = 0; i < ids.length; i += GET_MANY_BATCH) {
      const batch = ids.slice(i, i + GET_MANY_BATCH);
      const rows = await d.getAllAsync<Row>(`SELECT * FROM entries WHERE id IN (${batch.map(() => '?').join(',')})`, ...batch);
      out.push(...rows.map(fromRow));
    }
    return out;
  },

  async countDirty() {
    const row = await (await db()).getFirstAsync<{ n: number }>('SELECT COUNT(*) AS n FROM entries WHERE dirty = 1');
    return row?.n ?? 0;
  },

  async listDirty() {
    const rows = await (await db()).getAllAsync<Row>('SELECT * FROM entries WHERE dirty = 1');
    return rows.map(fromRow);
  },

  async markClean(id, pushedUpdatedAt) {
    await (await db()).runAsync(
      'UPDATE entries SET dirty = 0 WHERE id = ? AND updated_at = ?',
      id, pushedUpdatedAt,
    );
  },

  async getMeta(key) {
    const row = await (await db()).getFirstAsync<{ value: string }>('SELECT value FROM meta WHERE key = ?', key);
    return row?.value ?? null;
  },

  async setMeta(key, value) {
    await (await db()).runAsync(
      'INSERT INTO meta (key, value) VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value',
      key, value,
    );
  },

  async clear() {
    await (await db()).execAsync('DELETE FROM entries; DELETE FROM meta;');
  },
};
