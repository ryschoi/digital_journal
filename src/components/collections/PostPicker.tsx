import { useState } from 'react';
import { FlatList, Modal, Pressable, useWindowDimensions, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { setCollectionPosts } from '@/posts/posts';
import type { Collection, Post } from '@/posts/types';
import { useTheme } from '@/theme/useTheme';

import { Icon } from '../feed/Icon';
import { SheetToolbar } from '../feed/SheetToolbar';
import { CollectionCover } from './CollectionCover';

const COLUMNS = 3;
const GAP = 2;

/**
 * A sheet of every post, newest first, three to a row as in the Photos app's picker, for choosing what's in a collection:
 * the ones in it start ticked; tap to tick or untick as many as you like, then ✓ to save them.
 */
export function PostPicker({ collection, posts, visible, onClose }: { collection: Collection; posts: Post[]; visible: boolean; onClose: () => void }) {
  return (
    <Modal visible={visible} animationType="slide" presentationStyle="pageSheet" onRequestClose={onClose}>
      {/* Started afresh each time it opens, from what's in the collection then. */}
      {visible ? <Sheet collection={collection} posts={posts} onClose={onClose} /> : null}
    </Modal>
  );
}

function Sheet({ collection, posts, onClose }: { collection: Collection; posts: Post[]; onClose: () => void }) {
  const { colors } = useTheme();
  const insets = useSafeAreaInsets();
  const { width } = useWindowDimensions();
  const size = (width - GAP * (COLUMNS - 1)) / COLUMNS;
  const [ticked, setTicked] = useState(() => new Set(collection.postIds));
  const toggle = (id: string) =>
    setTicked((t) => {
      const next = new Set(t);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  // Posts it held that have since been deleted aren't shown, so they're dropped here too.
  const count = posts.filter((p) => ticked.has(p.id)).length;

  return (
    <View style={{ flex: 1, backgroundColor: colors.board }}>
      <SheetToolbar
        title={count === 0 ? 'Add Posts' : `${count} Selected`}
        doneLabel="Done"
        canDone
        onCancel={onClose}
        onDone={() => {
          onClose();
          void setCollectionPosts(
            collection.id,
            // In the order they were posted, oldest first, for any new ones.
            [...posts].reverse().filter((p) => ticked.has(p.id)).map((p) => p.id),
          );
        }}
      />
      <FlatList
        data={posts}
        keyExtractor={(p) => p.id}
        numColumns={COLUMNS}
        columnWrapperStyle={{ gap: GAP }}
        contentContainerStyle={{ gap: GAP, paddingTop: 16, paddingBottom: insets.bottom + 16 }}
        initialNumToRender={18}
        windowSize={5}
        renderItem={({ item }) => {
          const on = ticked.has(item.id);
          return (
            <Pressable
              onPress={() => toggle(item.id)}
              accessibilityRole="checkbox"
              accessibilityState={{ checked: on }}
              accessibilityLabel={`Post from ${new Date(item.createdAt).toLocaleDateString()}`}
              style={({ pressed }) => ({ opacity: pressed ? 0.7 : 1 })}
            >
              <CollectionCover posts={[item]} size={size} radius={0} />
              {/* Dimmed with a tick when chosen, as in Photos. */}
              {on ? <View pointerEvents="none" style={{ position: 'absolute', left: 0, top: 0, width: size, height: size, backgroundColor: colors.boardScrim }} /> : null}
              <View pointerEvents="none" style={{ position: 'absolute', right: 6, bottom: 6 }}>
                <Icon
                  ios={on ? 'checkmark.circle.fill' : 'circle'}
                  material={on ? 'check_circle' : 'radio_button_unchecked'}
                  size={22}
                  color={on ? colors.onBoard : colors.onBoardMuted}
                />
              </View>
            </Pressable>
          );
        }}
      />
    </View>
  );
}
