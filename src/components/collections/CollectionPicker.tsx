import { useMemo, useState } from 'react';
import { Modal, Pressable, ScrollView, Text as RNText, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { PAD } from '@/components/BoardHeader';
import { createCollection, setInCollection } from '@/posts/posts';
import type { Collection, Post } from '@/posts/types';
import { rememberCollection } from '@/posts/usePosts';
import { PRESSED_OPACITY } from '@/theme/controls';
import { useTheme } from '@/theme/useTheme';

import { Glass } from '../feed/Glass';
import { Icon } from '../feed/Icon';
import { SheetToolbar } from '../feed/SheetToolbar';
import { CollectionCover, postsIn } from './CollectionCover';
import { useNamePrompt } from './useNamePrompt';

const THUMB = 48;

/** Which collections a new post goes in: ones already made (`ids`) and new ones to make with it (`added`, by name). */
export type CollectionChoice = { ids: string[]; added: string[] };

export const NO_COLLECTIONS: CollectionChoice = { ids: [], added: [] };

/**
 * A sheet for which collections a post is in: every collection, ticked if it's in it; tap to tick or untick, or start a new
 * one with it. Nothing changes until Done.
 */
export function CollectionPicker({
  post,
  posts,
  collections,
  onClose,
}: {
  post: Post | null;
  posts: Post[];
  collections: Collection[];
  onClose: () => void;
}) {
  const { colors } = useTheme();
  const save = async (p: Post, { ids, added }: CollectionChoice) => {
    onClose();
    const ticked = new Set(ids);
    for (const c of collections) {
      const was = c.postIds.includes(p.id);
      if (was !== ticked.has(c.id)) await setInCollection(c.id, p.id, !was);
    }
    for (const name of added) rememberCollection(await createCollection(name, [p.id]));
  };
  return (
    <Modal visible={post !== null} animationType="slide" presentationStyle="pageSheet" backdropColor={colors.board} onRequestClose={onClose}>
      {/* Keyed so each post starts from the collections it's in. */}
      {post ? (
        <Sheet
          key={post.id}
          cover={[post]}
          initial={{ ids: collections.filter((c) => c.postIds.includes(post.id)).map((c) => c.id), added: [] }}
          posts={posts}
          collections={collections}
          onDone={(choice) => void save(post, choice)}
          onClose={onClose}
        />
      ) : null}
    </Modal>
  );
}

/**
 * The same sheet for a post that's still being written (in the post sheet): it only picks, and hands back what was picked on
 * Done (`onDone`), to be saved with the post.
 */
export function CollectionChooser({
  visible,
  chosen,
  posts,
  collections,
  onDone,
  onClose,
}: {
  visible: boolean;
  chosen: CollectionChoice;
  posts: Post[];
  collections: Collection[];
  onDone: (choice: CollectionChoice) => void;
  onClose: () => void;
}) {
  const { colors } = useTheme();
  return (
    <Modal visible={visible} animationType="slide" presentationStyle="pageSheet" backdropColor={colors.board} onRequestClose={onClose}>
      {visible ? <Sheet cover={[]} initial={chosen} posts={posts} collections={collections} onDone={onDone} onClose={onClose} /> : null}
    </Modal>
  );
}

function Sheet({
  cover,
  initial,
  posts,
  collections,
  onDone,
  onClose,
}: {
  /** What a new collection's cover shows: the post, if it's been made. */
  cover: Post[];
  initial: CollectionChoice;
  posts: Post[];
  collections: Collection[];
  onDone: (choice: CollectionChoice) => void;
  onClose: () => void;
}) {
  const { colors, space, type } = useTheme();
  const insets = useSafeAreaInsets();
  const byId = useMemo(() => new Map(posts.map((p) => [p.id, p])), [posts]);
  const [ticked, setTicked] = useState(() => new Set(initial.ids));
  // New collections to make on Done, with this post in them.
  const [added, setAdded] = useState<string[]>(initial.added);
  const { ask, prompt } = useNamePrompt();

  const toggle = (id: string) =>
    setTicked((t) => {
      const next = new Set(t);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });

  // Only collections that are still there.
  const done = () => onDone({ ids: collections.filter((c) => ticked.has(c.id)).map((c) => c.id), added });

  const row = (key: string, cover: React.ReactNode, name: string, detail: string, on: boolean, onPress: () => void) => (
    <Pressable
      key={key}
      onPress={onPress}
      accessibilityRole="checkbox"
      accessibilityState={{ checked: on }}
      accessibilityLabel={name}
      style={({ pressed }) => ({ flexDirection: 'row', alignItems: 'center', gap: space[4], paddingVertical: space[2], opacity: pressed ? PRESSED_OPACITY : 1 })}
    >
      {cover}
      <View style={{ flex: 1, gap: 2 }}>
        <RNText numberOfLines={1} style={[type.sheetBody, { color: colors.onBoard }]}>
          {name}
        </RNText>
        <RNText style={[type.postTime, { color: colors.onBoardMuted }]}>{detail}</RNText>
      </View>
      <Icon ios={on ? 'checkmark.circle.fill' : 'circle'} material={on ? 'check_circle' : 'radio_button_unchecked'} size={22} color={on ? colors.onBoard : colors.onBoardMuted} />
    </Pressable>
  );

  return (
    <View style={{ flex: 1, backgroundColor: colors.board }}>
      <SheetToolbar title="Add to Collection" doneLabel="Done" canDone onCancel={onClose} onDone={done} />
      <ScrollView contentContainerStyle={{ paddingHorizontal: PAD, paddingTop: space[5], paddingBottom: insets.bottom + PAD }}>
        <Pressable
          onPress={() => ask({ title: 'New Collection', initial: '', done: 'Add', then: (name) => setAdded((a) => [...a, name]) })}
          accessibilityRole="button"
          style={({ pressed }) => ({ flexDirection: 'row', alignItems: 'center', gap: space[4], paddingVertical: space[2], opacity: pressed ? PRESSED_OPACITY : 1 })}
        >
          <Glass style={{ width: THUMB, height: THUMB, borderRadius: 10, borderCurve: 'continuous', alignItems: 'center', justifyContent: 'center' }}>
            <Icon ios="plus" material="add" size={18} color={colors.onBoard} />
          </Glass>
          <RNText style={[type.sheetBody, { color: colors.onBoard }]}>New Collection</RNText>
        </Pressable>

        {added.map((name, i) =>
          row(`new-${i}`, <CollectionCover posts={cover} size={THUMB} radius={10} />, name, 'New', true, () => setAdded((a) => a.filter((_, j) => j !== i))),
        )}
        {/* As on the collections page: most recently changed first. */}
        {[...collections].sort((a, b) => b.updatedAt - a.updatedAt).map((c) => {
          const inIt = postsIn(c, byId);
          const count = inIt.length;
          return row(
            c.id,
            <CollectionCover posts={inIt} size={THUMB} radius={10} cover={c.cover} />,
            c.name,
            `${count} ${count === 1 ? 'item' : 'items'}`,
            ticked.has(c.id),
            () => toggle(c.id),
          );
        })}
      </ScrollView>
      {prompt}
    </View>
  );
}
