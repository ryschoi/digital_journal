import { useMemo, useState } from 'react';
import { Modal, Pressable, ScrollView, Text as RNText, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { PAD } from '@/components/BoardHeader';
import { createCollection, setInCollection } from '@/posts/posts';
import type { Collection, Post } from '@/posts/types';
import { rememberCollection } from '@/posts/usePosts';
import { PRESSED_OPACITY } from '@/theme/controls';
import { useTheme } from '@/theme/useTheme';

import { Icon } from '../feed/Icon';
import { SheetToolbar } from '../feed/SheetToolbar';
import { CollectionCover, postsIn } from './CollectionCover';
import { useNamePrompt } from './useNamePrompt';

const THUMB = 48;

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
  return (
    <Modal visible={post !== null} animationType="slide" presentationStyle="pageSheet" onRequestClose={onClose}>
      {/* Keyed so each post starts from the collections it's in. */}
      {post ? <Sheet key={post.id} post={post} posts={posts} collections={collections} onClose={onClose} /> : null}
    </Modal>
  );
}

function Sheet({ post, posts, collections, onClose }: { post: Post; posts: Post[]; collections: Collection[]; onClose: () => void }) {
  const { colors, space, type } = useTheme();
  const insets = useSafeAreaInsets();
  const byId = useMemo(() => new Map(posts.map((p) => [p.id, p])), [posts]);
  const [ticked, setTicked] = useState(() => new Set(collections.filter((c) => c.postIds.includes(post.id)).map((c) => c.id)));
  // New collections to make on Done, with this post in them.
  const [added, setAdded] = useState<string[]>([]);
  const { ask, prompt } = useNamePrompt();

  const toggle = (id: string) =>
    setTicked((t) => {
      const next = new Set(t);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });

  const done = async () => {
    onClose();
    for (const c of collections) {
      const was = c.postIds.includes(post.id);
      if (was !== ticked.has(c.id)) await setInCollection(c.id, post.id, !was);
    }
    for (const name of added) rememberCollection(await createCollection(name, [post.id]));
  };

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
      <SheetToolbar title="Add to Collection" doneLabel="Done" canDone onCancel={onClose} onDone={() => void done()} />
      <ScrollView contentContainerStyle={{ paddingHorizontal: PAD, paddingTop: space[5], paddingBottom: insets.bottom + PAD }}>
        <Pressable
          onPress={() => ask({ title: 'New Collection', initial: '', done: 'Add', then: (name) => setAdded((a) => [...a, name]) })}
          accessibilityRole="button"
          style={({ pressed }) => ({ flexDirection: 'row', alignItems: 'center', gap: space[4], paddingVertical: space[2], opacity: pressed ? PRESSED_OPACITY : 1 })}
        >
          <View style={{ width: THUMB, height: THUMB, borderRadius: 10, borderCurve: 'continuous', backgroundColor: colors.widgetFill, alignItems: 'center', justifyContent: 'center' }}>
            <Icon ios="plus" material="add" size={18} color={colors.onBoard} />
          </View>
          <RNText style={[type.sheetBody, { color: colors.onBoard }]}>New Collection</RNText>
        </Pressable>

        {added.map((name, i) =>
          row(`new-${i}`, <CollectionCover posts={[post]} size={THUMB} radius={10} />, name, 'New', true, () => setAdded((a) => a.filter((_, j) => j !== i))),
        )}
        {collections.map((c) => {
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
