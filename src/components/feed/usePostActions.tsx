import { useState } from 'react';
import { Alert, Platform } from 'react-native';

import { CollectionPicker } from '@/components/collections/CollectionPicker';
import { createPost, deletePost, updatePost } from '@/posts/posts';
import { contentOf, type Collection, type Post, type PostContent } from '@/posts/types';

import { Composer, type Draft } from './Composer';
import type { PostChoices } from './postActions';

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

/** A post's menu: a song's cover size, then Add to Collection, Edit and Delete. */
function postChoices(p: Post, onChange: (content: PostContent) => void, onCollect: () => void, onEdit: () => void, onDelete: () => void): PostChoices {
  return {
    cover:
      p.kind === 'song'
        ? { size: p.size ?? 'default', onChange: (size) => onChange({ kind: 'song', song: p.song, note: p.note, size: size === 'large' ? 'large' : undefined, date: p.date }) }
        : undefined,
    actions: [
      { label: 'Add to Collection', systemImage: 'rectangle.stack.badge.plus', materialIcon: 'library_add', onPress: onCollect },
      { label: 'Edit', systemImage: 'pencil', materialIcon: 'edit', onPress: onEdit },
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
  const [batch, setBatch] = useState<Draft[] | null>(null);
  // The post whose collections are being picked.
  const [collecting, setCollecting] = useState<Post | null>(null);

  function save({ id, content }: { id?: string; content: PostContent }) {
    setDraft(null);
    const saving = id ? updatePost(id, content) : createPost(content);
    saving.catch((e) => Alert.alert("Couldn't save the post", e instanceof Error ? e.message : String(e)));
    onSaved?.(!id);
  }

  function saveBatch(drafts: Draft[]) {
    setBatch(null);
    // One after another, so the first stays the oldest of any with no date of their own.
    drafts
      .reduce((done, d) => done.then(() => createPost(d.content)), Promise.resolve())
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
      p,
      (content) => save({ id: p.id, content }),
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
