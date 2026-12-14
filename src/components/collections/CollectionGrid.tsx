import { router } from 'expo-router';
import { memo, useMemo } from 'react';
import { ActionSheetIOS, Alert, Platform, Pressable, ScrollView, StyleSheet, Text as RNText, useWindowDimensions, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { mark } from '@/lib/perfLog';
import { BOTTOM_SPACE, PAD, RADIUS } from '@/components/BoardHeader';
import { createCollection, deleteCollection, renameCollection } from '@/posts/posts';
import type { Collection, Post } from '@/posts/types';
import { forgetCollection, rememberCollection } from '@/posts/usePosts';
import { PRESSED_OPACITY } from '@/theme/controls';
import { useTheme } from '@/theme/useTheme';

import { PillButton } from '../feed/FilterPill';
import { PostCover, postsIn } from './CollectionCover';
import { useNamePrompt } from './useNamePrompt';

/** Asks before deleting a collection (its posts stay). */
export function confirmDeleteCollection(name: string, onConfirm: () => void) {
  const message = 'The posts in it stay in your journal.';
  if (Platform.OS === 'web') {
    if (window.confirm(`Delete “${name}”? ${message}`)) onConfirm();
    return;
  }
  Alert.alert(`Delete “${name}”?`, message, [
    { text: 'Cancel', style: 'cancel' },
    { text: 'Delete', style: 'destructive', onPress: onConfirm },
  ]);
}

/** Room between covers, across and down. */
const COVER_GAP = 16;
/** How much of the board's scrim lies over a premade one's cover, so its name on it reads: darkened, not dark. */
const TITLED_DIM = 0.75;

/**
 * One collection: its cover, then its name and how many posts are in it. Tap to open; hold to rename or delete (yours only).
 * `titled` (the premade ones): its name's on its cover instead, which is darkened for it, with just the count below.
 */
const CollectionTile = memo(function CollectionTile({
  collection,
  posts,
  size,
  onLongPress,
  titled = false,
}: {
  collection: Collection;
  posts: Post[];
  size: number;
  onLongPress?: (c: Collection) => void;
  titled?: boolean;
}) {
  const { colors, space, type } = useTheme();
  const count = posts.length;
  const items = `${count} ${count === 1 ? 'item' : 'items'}`;
  return (
    <Pressable
      onPress={() => {
        mark('collection tapped');
        router.push({ pathname: '/collection/[id]', params: { id: collection.id } });
      }}
      onLongPress={onLongPress ? () => onLongPress(collection) : undefined}
      delayLongPress={350}
      accessibilityRole="button"
      accessibilityLabel={`${collection.name}, ${items}`}
      style={({ pressed }) => ({ width: size, gap: space[2], opacity: pressed ? PRESSED_OPACITY : 1 })}
    >
      <View style={{ width: size, height: size, borderRadius: RADIUS, borderCurve: 'continuous', overflow: 'hidden', backgroundColor: colors.board }}>
        <PostCover posts={posts} size={size} cover={collection.cover} />
        {titled ? (
          <View style={[StyleSheet.absoluteFill, { justifyContent: 'flex-end', padding: space[3] }]}>
            <View style={[StyleSheet.absoluteFill, { backgroundColor: colors.boardScrim, opacity: TITLED_DIM }]} />
            <RNText numberOfLines={2} style={[type.sheetTitle, { color: colors.onBoard }]}>
              {collection.name}
            </RNText>
          </View>
        ) : null}
      </View>
      <View style={{ gap: 2 }}>
        {titled ? null : (
          <RNText numberOfLines={1} style={[type.widgetText, { color: colors.onBoard }]}>
            {collection.name}
          </RNText>
        )}
        <RNText style={[type.widgetCaption, { color: colors.onBoardMuted }]}>{items}</RNText>
      </View>
    </Pressable>
  );
});

/**
 * The Collections page. The premade ones ("This past week") sit on a shelf along the top, which scrolls sideways, the same size as yours; yours are
 * below in two columns, last edited first. Tap one to open it; hold one of yours to rename or delete it (premade ones can't
 * be changed). "+ New" is in the top right.
 */
export function CollectionGrid({ collections, premade, posts }: { collections: Collection[]; premade: Collection[]; posts: Post[] }) {
  const { colors, space, type } = useTheme();
  const insets = useSafeAreaInsets();
  const { width } = useWindowDimensions();
  const byId = useMemo(() => new Map(posts.map((p) => [p.id, p])), [posts]);
  const { ask, prompt } = useNamePrompt();
  // Premade ones in their own order (past week, past month, ...); yours last edited first (renamed, or a post added or taken out).
  const shelf = useMemo(() => premade.map((c) => ({ c, inIt: postsIn(c, byId) })), [premade, byId]);
  const yours = useMemo(
    () => [...collections].sort((a, b) => b.updatedAt - a.updatedAt).map((c) => ({ c, inIt: postsIn(c, byId) })),
    [collections, byId],
  );
  const tile = (width - PAD * 2 - COVER_GAP) / 2;

  const open = (id: string) => router.push({ pathname: '/collection/[id]', params: { id } });
  // Once it's made, it opens, ready for posts to be added to it. It's put in the shared journal first, so its screen finds
  // it straight away rather than waiting for the reload.
  const newCollection = () =>
    ask({
      title: 'New Collection',
      initial: '',
      done: 'Add',
      then: (name) =>
        void createCollection(name).then((c) => {
          rememberCollection(c);
          open(c.id);
        }),
    });
  const manage = (c: Collection) => {
    const rename = () => ask({ title: 'Rename Collection', initial: c.name, done: 'Save', then: (name) => void renameCollection(c.id, name) });
    const remove = () => confirmDeleteCollection(c.name, () => void deleteCollection(c.id).then(() => forgetCollection(c.id)));
    if (Platform.OS === 'ios') {
      ActionSheetIOS.showActionSheetWithOptions({ title: c.name, options: ['Rename', 'Delete', 'Cancel'], destructiveButtonIndex: 1, cancelButtonIndex: 2 }, (i) => {
        if (i === 0) rename();
        if (i === 1) remove();
      });
      return;
    }
    Alert.alert(c.name, undefined, [
      { text: 'Rename', onPress: rename },
      { text: 'Delete', style: 'destructive', onPress: remove },
      { text: 'Cancel', style: 'cancel' },
    ]);
  };

  const heading = [type.sheetTitle, { color: colors.onBoard, paddingHorizontal: PAD }];

  return (
    <View style={{ flex: 1 }}>
      <ScrollView
        showsVerticalScrollIndicator={false}
        contentContainerStyle={{ paddingTop: space[2], paddingBottom: insets.bottom + BOTTOM_SPACE + space[5], gap: space[5] }}
      >
        <View style={{ paddingHorizontal: PAD, flexDirection: 'row', justifyContent: 'flex-end' }}>
          <PillButton ios="plus" material="add" label="New" accessibilityLabel="New collection" onPress={newCollection} />
        </View>

        {shelf.length > 0 ? (
          <View style={{ gap: space[3] }}>
            <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ paddingHorizontal: PAD, gap: COVER_GAP }}>
              {shelf.map(({ c, inIt }) => (
                <CollectionTile key={c.id} collection={c} posts={inIt} size={tile} titled />
              ))}
            </ScrollView>
          </View>
        ) : null}

        <View style={{ gap: space[3] }}>
          {shelf.length > 0 ? <RNText style={heading}>Yours</RNText> : null}
          {yours.length > 0 ? (
            <View style={{ paddingHorizontal: PAD, flexDirection: 'row', flexWrap: 'wrap', columnGap: COVER_GAP, rowGap: space[5] }}>
              {yours.map(({ c, inIt }) => (
                <CollectionTile key={c.id} collection={c} posts={inIt} size={tile} onLongPress={manage} />
              ))}
            </View>
          ) : (
            <RNText style={[type.widgetCaption, { color: colors.onBoardMuted, paddingHorizontal: PAD, paddingTop: space[4], textAlign: 'center' }]}>
              No collections yet.
            </RNText>
          )}
        </View>
      </ScrollView>
      {prompt}
    </View>
  );
}
