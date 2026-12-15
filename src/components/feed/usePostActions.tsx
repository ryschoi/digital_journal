import { useState } from 'react';
import { Alert, Platform } from 'react-native';

import { CollectionPicker } from '@/components/collections/CollectionPicker';
import { createCollection, createPost, deletePost, setInCollection, updatePost } from '@/posts/posts';
import { rememberCollection } from '@/posts/usePosts';
import { contentOf, type Collection, type Post } from '@/posts/types';

import { Composer, type Draft, type ReadyDraft } from './Composer';
import type { PostChoices } from './postActions';

/**
 * Puts each of the new posts (`made`, by id, with the collections chosen for it) in its collections. A new collection named
 * for several of them is made once, with all of them in it, in the order they were posted.
 */
async function collect(made: { id: string; draft: ReadyDraft }[]) {
  for (const { id, draft } of made) for (const c of draft.collections?.ids ?? []) await setInCollection(c, id, true);
  const named = new Map<string, string[]>();
  for (const { id, draft } of made)
    for (const name of draft.collections?.added ?? []) named.set(name.trim(), [...(named.get(name.trim()) ?? []), id]);
  for (const [name, ids] of named) rememberCollection(await createCollection(name, ids));
}

function confirmDelete(onConfirm: () => void) {
  const message = 'It will be deleted from your journal on all your devices.';
  if (Platform.OS === 'web') {
    if (window.confirm(`Delete post? ${message}`)) onConfirm();
    return;
  }
  Alert.alert('Delete post?', message, [
    { text: 'Cancel', style: 'cancel' },
    { text: 'Delete', style: 'destructive', onPress: onConfirm },
  ]);
}

/** A post's menu: Edit collections, Edit post and Delete. */
function postChoices(onCollect: () => void, onEdit: () => void, onDelete: () => void): PostChoices {
  return {
    actions: [
      { label: 'Edit collections', systemImage: 'rectangle.stack.badge.plus', materialIcon: 'library_add', onPress: onCollect },
      { label: 'Edit post', systemImage: 'pencil', materialIcon: 'edit', onPress: onEdit },
      { label: 'Delete', systemImage: 'trash', materialIcon: 'delete', destructive: true, onPress: onDelete },
    ],
  };
}

/**
 * What a post's menu does, wherever it's shown (the feed, or a photo zoomed in on on the map): its choices (`choicesFor`),
 * and the sheets they open (`sheets`, to render once). `setDraft` opens the post sheet for a new post too; `onSaved` hears
 * when one is saved, and whether it was new.
 */
export function usePostActions({ posts, collections, onSaved }: { posts: Post[]; collections: Collection[]; onSaved?: (isNew: boolean) => void }) {
  const [draft, setDraft] = useState<Draft | null>(null);
  // Several new posts written side by side, when photos were picked together.
  const [batch, setBatch] = useState<ReadyDraft[] | null>(null);
  // The post whose collections are being picked.
  const [collecting, setCollecting] = useState<Post | null>(null);

  function save(d: ReadyDraft) {
    const { id, content } = d;
    setDraft(null);
    const saving = id ? updatePost(id, content) : createPost(content).then((made) => collect([{ id: made, draft: d }]));
    saving.catch((e) => Alert.alert("Couldn't save the post", e instanceof Error ? e.message : String(e)));
    onSaved?.(!id);
  }

  function saveBatch(drafts: ReadyDraft[]) {
    setBatch(null);
    // One after another, so the first stays the oldest of any with no date of their own.
    drafts
      .reduce(
        (done, d) => done.then(async (made) => [...made, { id: await createPost(d.content), draft: d }]),
        Promise.resolve<{ id: string; draft: ReadyDraft }[]>([]),
      )
      .then(collect)
      .catch((e) => Alert.alert("Couldn't save the posts", e instanceof Error ? e.message : String(e)));
    onSaved?.(true);
  }

  function closeBatch() {
    Alert.alert('Discard these posts?', `${batch?.length ?? 0} posts won't be added.`, [
      { text: 'Keep editing', style: 'cancel' },
      { text: 'Discard', style: 'destructive', onPress: () => setBatch(null) },
    ]);
  }

  const choicesFor = (p: Post) =>
    postChoices(
      () => setCollecting(p),
      () => setDraft({ id: p.id, content: contentOf(p), createdAt: p.createdAt }),
      () => confirmDelete(() => void deletePost(p.id)),
    );

  const sheets = (
    <>
      <Composer draft={draft} batch={batch} onPost={save} onPostBatch={saveBatch} onClose={() => (batch ? closeBatch() : setDraft(null))} />
      <CollectionPicker post={collecting} posts={posts} collections={collections} onClose={() => setCollecting(null)} />
    </>
  );

  return { choicesFor, sheets, draft: draft ?? (batch ? batch[0] : null), setDraft, startBatch: setBatch };
}
