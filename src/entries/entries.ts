import { randomUUID } from 'expo-crypto';

import { requireActiveKey } from '../crypto/activeKey';
import { openJSON, sealJSON } from '../crypto/cipher';
import { randomBytes } from '../crypto/random';
import { localStore } from '../db/localStore';
import { syncEngine } from '../sync/syncEngine';

/**
 * Everything inside an entry is encrypted as one JSON blob, so new fields
 * (mood, tags, prompts...) can be added here without any server changes.
 */
export type EntryContent = {
  title: string;
  body: string;
};

export type Entry = EntryContent & {
  id: string;
  createdAt: number;
  updatedAt: number;
};

// The entry id is used as associated data, so ciphertext can't be moved to another entry.
const encrypt = (id: string, content: EntryContent) =>
  sealJSON(requireActiveKey(), content, randomBytes(24), `entry:${id}`);

const decrypt = (id: string, ciphertext: string) =>
  openJSON<EntryContent>(requireActiveKey(), ciphertext, `entry:${id}`);

function afterWrite() {
  syncEngine.notifyLocalChange();
  syncEngine.requestSync();
}

export async function listEntries(): Promise<Entry[]> {
  const rows = await localStore.listActive();
  const entries: Entry[] = [];
  for (const row of rows) {
    try {
      entries.push({ id: row.id, createdAt: row.createdAt, updatedAt: row.updatedAt, ...decrypt(row.id, row.ciphertext) });
    } catch {
      console.warn(`Could not decrypt entry ${row.id}`);
    }
  }
  return entries;
}

export async function getEntry(id: string): Promise<Entry | null> {
  const row = await localStore.get(id);
  if (!row || row.deleted) return null;
  return { id, createdAt: row.createdAt, updatedAt: row.updatedAt, ...decrypt(id, row.ciphertext) };
}

export async function createEntry(content: EntryContent): Promise<Entry> {
  const id = randomUUID();
  const now = Date.now();
  await localStore.upsert({ id, ciphertext: encrypt(id, content), createdAt: now, updatedAt: now, deleted: false, dirty: true });
  afterWrite();
  return { id, createdAt: now, updatedAt: now, ...content };
}

export async function updateEntry(id: string, content: EntryContent): Promise<void> {
  const existing = await localStore.get(id);
  if (!existing) throw new Error('Entry not found');
  // Keep the clock moving forward even if this device's clock is behind.
  const updatedAt = Math.max(Date.now(), existing.updatedAt + 1);
  await localStore.upsert({ ...existing, ciphertext: encrypt(id, content), updatedAt, dirty: true });
  afterWrite();
}

/** Soft delete: a tombstone syncs to other devices. Its content is wiped. */
export async function deleteEntry(id: string): Promise<void> {
  const existing = await localStore.get(id);
  if (!existing) return;
  const updatedAt = Math.max(Date.now(), existing.updatedAt + 1);
  await localStore.upsert({ ...existing, ciphertext: encrypt(id, { title: '', body: '' }), deleted: true, updatedAt, dirty: true });
  afterWrite();
}
