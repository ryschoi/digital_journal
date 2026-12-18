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
 * date is the entry's `createdAt`, which the server keeps as first written, unless
 * the blob has a `date` (set by the user), which wins.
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

/**
 * Every post, newest first, and every collection, newest first. Read newest first, a batch at a time; with many to read (on
 * opening), `onFirst` hears the newest few before the rest are read, so they can be shown straight away, and how many
 * entries are still to read (posts or collections: which, isn't known until they're read).
 */
export async function listJournal(onFirst?: (journal: Journal, waiting: number) => void): Promise<Journal> {
  const began = Date.now();
  const took = { stamps: 0, read: 0, decrypt: 0, first: 0, entries: 0, decrypted: 0 };
  // The journal from what's been decrypted so far, newest first.
  const gather = (stamps: { id: string }[]) => {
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
  const read = async (first?: (journal: Journal, waiting: number) => void) => {
    let at = Date.now();
    const stamps = await localStore.listActiveStamps();
    took.stamps += Date.now() - at;
    took.entries = stamps.length;
    // Newest first, as the stamps are, in batches: the first (about a screen's worth) can be shown before the rest are
    // read, and between batches the app gets to draw and answer touches.
    const stale = stamps.filter((s) => decrypted.get(s.id)?.updatedAt !== s.updatedAt).map((s) => s.id);
    for (let i = 0; i < stale.length; ) {
      const size = i === 0 ? FIRST_BATCH : BATCH;
      const batch = stale.slice(i, i + size);
      i += size;
      at = Date.now();
      const rows = await localStore.getMany(batch);
      took.read += Date.now() - at;
      at = Date.now();
      for (const row of rows) {
        if (row.deleted) continue;
        try {
          const content = decrypt(row);
          const times = { id: row.id, createdAt: row.createdAt, updatedAt: row.updatedAt };
          const entry: Decrypted = !('kind' in content)
            ? { kind: 'old', value: { row: { id: row.id, createdAt: row.createdAt }, content } }
            : content.kind === 'collection'
              ? { kind: 'collection', value: { ...content, ...times } }
              : { kind: 'post', value: { ...content, ...times, createdAt: content.date ?? times.createdAt } };
          decrypted.set(row.id, { updatedAt: row.updatedAt, entry });
          took.decrypted++;
        } catch {
          console.warn(`Could not decrypt entry ${row.id}`);
        }
      }
      took.decrypt += Date.now() - at;
      if (i < stale.length) {
        // The newest, shown while the rest are read.
        if (first && took.first === 0) {
          const { posts, collections } = gather(stamps.filter((s) => decrypted.has(s.id)));
          took.first = Date.now() - began;
          first(sorted({ posts, collections }), stale.length - i);
        }
        await new Promise((resolve) => setTimeout(resolve, 0));
      }
    }
    // Ones deleted since aren't kept.
    const active = new Set(stamps.map((s) => s.id));
    for (const id of decrypted.keys()) if (!active.has(id)) decrypted.delete(id);
    return gather(stamps);
  };
  let { posts, collections, old } = await read(onFirst);
  if (old.length > 0) {
    converting ??= convert(old).finally(() => (converting = null));
    await converting;
    ({ posts, collections } = await read());
  }
  // How long opening took, and where (counts and times only, never what's in the journal). Only while developing.
  if (__DEV__ && took.decrypted > 0) {
    console.log(
      `[journal] ${took.entries} entries, ${took.decrypted} decrypted · list ${took.stamps}ms · read ${took.read}ms · decrypt ${took.decrypt}ms` +
        (took.first ? ` · first shown at ${took.first}ms` : '') +
        ` · all at ${Date.now() - began}ms`,
    );
  }
  return sorted({ posts, collections });
}

type Journal = { posts: Post[]; collections: Collection[] };
/** How many entries are read and decrypted first on opening, before the rest, so the newest show straight away; and how many at a time after that. */
const FIRST_BATCH = 16;
const BATCH = 24;
const sorted = ({ posts, collections }: Journal): Journal => ({
  posts: posts.sort((a, b) => b.createdAt - a.createdAt),
  collections: collections.sort((a, b) => b.createdAt - a.createdAt),
});

/** Every post, newest first. */
export const listPosts = async () => (await listJournal()).posts;

/** A new post. Resolves its id, once it's been saved. */
export async function createPost(content: PostContent): Promise<string> {
  const id = randomUUID();
  const now = Date.now();
  await localStore.upsert({ id, ciphertext: encrypt(id, content), createdAt: now, updatedAt: now, deleted: false, dirty: true });
  afterWrite();
  return id;
}

/** Changes what a post says, and its date if `content.date` is set. */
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
