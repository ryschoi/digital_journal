import { Image } from 'expo-image';
import { useState } from 'react';
import { FlatList, Modal, Pressable, StyleSheet, Text as RNText, useWindowDimensions, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { PAD } from '@/components/BoardHeader';
import { setCollectionCover } from '@/posts/posts';
import type { Collection, Post } from '@/posts/types';
import { PRESSED_OPACITY } from '@/theme/controls';
import { useTheme } from '@/theme/useTheme';

import { Icon } from '../feed/Icon';
import { SheetToolbar } from '../feed/SheetToolbar';
import { coverChoices, coverOf, type CoverChoice } from './CollectionCover';

const COLUMNS = 3;
const GAP = 2;

/**
 * A sheet of every picture in a collection that can be its cover (its photos and its songs' album covers, newest first),
 * three to a row as in the Photos app's picker. The current cover starts ticked; tap another to tick it instead, then Done
 * to make it the cover.
 */
export function CoverPicker({ collection, posts, visible, onClose }: { collection: Collection; posts: Post[]; visible: boolean; onClose: () => void }) {
  const { colors } = useTheme();
  return (
    <Modal visible={visible} animationType="slide" presentationStyle="pageSheet" backdropColor={colors.board} onRequestClose={onClose}>
      {/* Started afresh each time it opens, from the cover then. */}
      {visible ? <Sheet collection={collection} posts={posts} onClose={onClose} /> : null}
    </Modal>
  );
}

function Sheet({ collection, posts, onClose }: { collection: Collection; posts: Post[]; onClose: () => void }) {
  const { colors, type } = useTheme();
  const insets = useSafeAreaInsets();
  const { width } = useWindowDimensions();
  const size = (width - GAP * (COLUMNS - 1)) / COLUMNS;
  const choices = coverChoices(posts);
  const [ticked, setTicked] = useState<CoverChoice | undefined>(() => coverOf(choices, collection.cover));

  return (
    <View style={{ flex: 1, backgroundColor: colors.board }}>
      <SheetToolbar
        title="Choose Cover"
        doneLabel="Done"
        canDone={ticked !== undefined}
        onCancel={onClose}
        onDone={() => {
          onClose();
          if (ticked) void setCollectionCover(collection.id, ticked.pick);
        }}
      />
      {choices.length ? (
        <FlatList
          data={choices}
          keyExtractor={(c) => c.key}
          numColumns={COLUMNS}
          columnWrapperStyle={{ gap: GAP }}
          contentContainerStyle={{ gap: GAP, paddingTop: 16, paddingBottom: insets.bottom + 16 }}
          initialNumToRender={18}
          windowSize={5}
          renderItem={({ item }) => {
            const on = item.key === ticked?.key;
            return (
              <Pressable
                onPress={() => setTicked(item)}
                accessibilityRole="radio"
                accessibilityState={{ selected: on }}
                accessibilityLabel={item.song ? 'Album cover' : 'Photo'}
                style={({ pressed }) => ({ width: size, height: size, opacity: pressed ? PRESSED_OPACITY : 1 })}
              >
                <Image source={{ uri: item.uri }} contentFit="cover" style={StyleSheet.absoluteFill} transition={150} />
                {/* Dimmed with a tick when chosen, as in Photos. */}
                {on ? <View pointerEvents="none" style={[StyleSheet.absoluteFill, { backgroundColor: colors.boardScrim }]} /> : null}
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
      ) : (
        <RNText style={[type.body, { color: colors.onBoardMuted, textAlign: 'center', paddingHorizontal: PAD, paddingTop: 32 }]}>
          Add photos or songs to choose a cover.
        </RNText>
      )}
    </View>
  );
}
