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
import type { Post, PostContent } from './types';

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
const encrypt = (id: string, content: PostContent | Record<string, never>) =>
  sealJSON(requireActiveKey(), content, randomBytes(24), `entry:${id}`);

const decrypt = (row: LocalEntry) => openJSON<PostContent | OldContent>(requireActiveKey(), row.ciphertext, `entry:${row.id}`);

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
async function convert(old: { row: LocalEntry; content: OldContent }[]) {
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

/** Every post, newest first. */
export async function listPosts(): Promise<Post[]> {
  const read = async () => {
    const posts: Post[] = [];
    const old: { row: LocalEntry; content: OldContent }[] = [];
    for (const row of await localStore.listActive()) {
      try {
        const content = decrypt(row);
        if ('kind' in content) posts.push({ ...content, id: row.id, createdAt: row.createdAt, updatedAt: row.updatedAt });
        else old.push({ row, content });
      } catch {
        console.warn(`Could not decrypt entry ${row.id}`);
      }
    }
    return { posts, old };
  };
  let { posts, old } = await read();
  if (old.length > 0) {
    converting ??= convert(old).finally(() => (converting = null));
    await converting;
    ({ posts } = await read());
  }
  return posts.sort((a, b) => b.createdAt - a.createdAt);
}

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
