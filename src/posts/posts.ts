import { hmac } from '@noble/hashes/hmac.js';
import { sha256 } from '@noble/hashes/sha2.js';
import { bytesToHex } from '@noble/hashes/utils.js';
import { randomUUID } from 'expo-crypto';

import { requireActiveKey } from '../crypto/activeKey';
import { openJSON, sealJSON } from '../crypto/cipher';
import { utf8Encode } from '../crypto/encoding';
import { randomBytes } from '../crypto/random';
import { localStore } from '../db/localStore';
import type { LocalEntry } from '../db/types';
import { syncEngine } from '../sync/syncEngine';
import { postsFromOld, type OldContent } from './legacy';
import type { Collection, CollectionContent, CoverPick, Post, PostContent } from './types';

/**
 * One entry per post. Everything inside it is encrypted as one JSON blob; its
 * date is the entry's `createdAt`, which the server keeps as first written.
 */

/**
 * An id derived from `label` with the master key, shaped as a v4 UUID (the
 * server column is `uuid`). The same label gives the same id on every device,
 * and the server can't tell what it was made from.
 */
function keyedId(label: string): string {
  const h = bytesToHex(hmac(sha256, requireActiveKey(), utf8Encode(label))).slice(0, 32);
  const variant = ((parseInt(h[16], 16) & 0x3) | 0x8).toString(16);
  return `${h.slice(0, 8)}-${h.slice(8, 12)}-4${h.slice(13, 16)}-${variant}${h.slice(17, 20)}-${h.slice(20, 32)}`;
}

// The entry id is used as associated data, so ciphertext can't be moved to another entry.
const encrypt = (id: string, content: PostContent | CollectionContent | Record<string, never>) =>
  sealJSON(requireActiveKey(), content, randomBytes(24), `entry:${id}`);

const decrypt = (row: LocalEntry) => openJSON<PostContent | CollectionContent | OldContent>(requireActiveKey(), row.ciphertext, `entry:${row.id}`);

function afterWrite() {
  syncEngine.notifyLocalChange();
  syncEngine.requestSync();
}

/**
 * Turns entries from before posts (a day's board, or a title and body) into
 * posts, and retires them. The posts' ids come from the old entry's, so two
 * devices doing this make the same posts rather than duplicates; one that's
 * already here (say, synced from the other device) is left as it is.
 */
async function convert(old: { row: Pick<LocalEntry, 'id' | 'createdAt'>; content: OldContent }[]) {
  for (const { row, content } of old) {
    for (const p of postsFromOld(content, row.createdAt)) {
      const id = keyedId(`post:${row.id}:${p.key}`);
      if (await localStore.get(id)) continue;
      await localStore.upsert({ id, ciphertext: encrypt(id, p.content), createdAt: p.createdAt, updatedAt: Date.now(), deleted: false, dirty: true });
    }
    await deleteEntry(row.id, false);
  }
  afterWrite();
}

// One conversion at a time, however many screens ask for posts at once.
let converting: Promise<void> | null = null;

type Decrypted =
  | { kind: 'post'; value: Post }
  | { kind: 'collection'; value: Collection }
  | { kind: 'old'; value: { row: Pick<LocalEntry, 'id' | 'createdAt'>; content: OldContent } };

/**
 * Entries already decrypted, by id, with the edit time they were decrypted at. A reload only reads and decrypts the entries
 * that are new or have changed since (by their `updatedAt`), rather than every one, photos and all, each time. Only ever in
 * memory: the store itself stays ciphertext. Kept as the same objects while unchanged, so screens can tell they're the same.
 */
const decrypted = new Map<string, { updatedAt: number; entry: Decrypted }>();

/** Forgets what's been decrypted (when nothing's showing the journal any more, say on signing out). */
export function forgetDecrypted() {
  decrypted.clear();
}

/** Every post, newest first, and every collection, newest first. */
export async function listJournal(): Promise<{ posts: Post[]; collections: Collection[] }> {
  const read = async () => {
    const stamps = await localStore.listActiveStamps();
    const stale = stamps.filter((s) => decrypted.get(s.id)?.updatedAt !== s.updatedAt).map((s) => s.id);
    for (const row of stale.length ? await localStore.getMany(stale) : []) {
      if (row.deleted) continue;
      try {
        const content = decrypt(row);
        const times = { id: row.id, createdAt: row.createdAt, updatedAt: row.updatedAt };
        const entry: Decrypted = !('kind' in content)
          ? { kind: 'old', value: { row: { id: row.id, createdAt: row.createdAt }, content } }
          : content.kind === 'collection'
            ? { kind: 'collection', value: { ...content, ...times } }
            : { kind: 'post', value: { ...content, ...times } };
        decrypted.set(row.id, { updatedAt: row.updatedAt, entry });
      } catch {
        console.warn(`Could not decrypt entry ${row.id}`);
      }
    }
    // Ones deleted since aren't kept.
    const active = new Set(stamps.map((s) => s.id));
    for (const id of decrypted.keys()) if (!active.has(id)) decrypted.delete(id);

    const posts: Post[] = [];
    const collections: Collection[] = [];
    const old: { row: Pick<LocalEntry, 'id' | 'createdAt'>; content: OldContent }[] = [];
    for (const { id } of stamps) {
      const entry = decrypted.get(id)?.entry;
      if (entry?.kind === 'post') posts.push(entry.value);
      else if (entry?.kind === 'collection') collections.push(entry.value);
      else if (entry?.kind === 'old') old.push(entry.value);
    }
    return { posts, collections, old };
  };
  let { posts, collections, old } = await read();
  if (old.length > 0) {
    converting ??= convert(old).finally(() => (converting = null));
    await converting;
    ({ posts, collections } = await read());
  }
  return { posts: posts.sort((a, b) => b.createdAt - a.createdAt), collections: collections.sort((a, b) => b.createdAt - a.createdAt) };
}

/** Every post, newest first. */
export const listPosts = async () => (await listJournal()).posts;

export async function createPost(content: PostContent): Promise<void> {
  const id = randomUUID();
  const now = Date.now();
  await localStore.upsert({ id, ciphertext: encrypt(id, content), createdAt: now, updatedAt: now, deleted: false, dirty: true });
  afterWrite();
}

/** Changes what a post says. Its date stays when it was posted. */
export async function updatePost(id: string, content: PostContent): Promise<void> {
  const existing = await localStore.get(id);
  if (!existing) return;
  // Keep the clock moving forward even if this device's clock is behind.
  const updatedAt = Math.max(Date.now(), existing.updatedAt + 1);
  await localStore.upsert({ ...existing, ciphertext: encrypt(id, content), updatedAt, dirty: true });
  afterWrite();
}

export const deletePost = (id: string) => deleteEntry(id);

/** Soft delete: a tombstone syncs to other devices. Its content is wiped. */
async function deleteEntry(id: string, notify = true): Promise<void> {
  const existing = await localStore.get(id);
  if (!existing) return;
  const updatedAt = Math.max(Date.now(), existing.updatedAt + 1);
  await localStore.upsert({ ...existing, ciphertext: encrypt(id, {}), deleted: true, updatedAt, dirty: true });
  if (notify) afterWrite();
}

/** A new collection, with `postIds` in it to start with. Resolves it, as it's been saved. */
export async function createCollection(name: string, postIds: string[] = []): Promise<Collection> {
  const id = randomUUID();
  const now = Date.now();
  const content: CollectionContent = { kind: 'collection', name: name.trim(), postIds };
  await localStore.upsert({ id, ciphertext: encrypt(id, content), createdAt: now, updatedAt: now, deleted: false, dirty: true });
  afterWrite();
  return { ...content, id, createdAt: now, updatedAt: now };
}

async function changeCollection(id: string, change: (c: CollectionContent) => CollectionContent): Promise<void> {
  const existing = await localStore.get(id);
  if (!existing || existing.deleted) return;
  const content = decrypt(existing);
  if (!('kind' in content) || content.kind !== 'collection') return;
  const updatedAt = Math.max(Date.now(), existing.updatedAt + 1);
  await localStore.upsert({ ...existing, ciphertext: encrypt(id, change(content)), updatedAt, dirty: true });
  afterWrite();
}

export const renameCollection = (id: string, name: string) => changeCollection(id, (c) => ({ ...c, name: name.trim() }));

/** Chooses the photo on a collection's cover, or (with null) goes back to its newest picture. */
export const setCollectionCover = (id: string, cover: CoverPick | null) =>
  changeCollection(id, (c) => {
    const { cover: _old, ...rest } = c;
    return cover ? { ...rest, cover } : rest;
  });

/** Puts a post in a collection (at the end), or takes it out. */
export const setInCollection = (id: string, postId: string, inIt: boolean) =>
  changeCollection(id, (c) => ({
    ...c,
    postIds: inIt ? (c.postIds.includes(postId) ? c.postIds : [...c.postIds, postId]) : c.postIds.filter((p) => p !== postId),
  }));

/** Makes a collection hold just `postIds`: ones already in it keep their place, new ones go at the end. */
export const setCollectionPosts = (id: string, postIds: string[]) =>
  changeCollection(id, (c) => {
    const wanted = new Set(postIds);
    const kept = c.postIds.filter((p) => wanted.has(p));
    const had = new Set(kept);
    return { ...c, postIds: [...kept, ...postIds.filter((p) => !had.has(p))] };
  });

/** Deletes the collection, not its posts. */
export const deleteCollection = (id: string) => deleteEntry(id);
