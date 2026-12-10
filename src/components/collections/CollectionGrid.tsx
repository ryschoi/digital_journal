import { router } from 'expo-router';
import { useMemo } from 'react';
import { ActionSheetIOS, Alert, Platform, Pressable, Text as RNText, useWindowDimensions, View } from 'react-native';

import { PAD, RADIUS } from '@/components/BoardHeader';
import { createCollection, deleteCollection, renameCollection } from '@/posts/posts';
import type { Collection, Post } from '@/posts/types';
import { forgetCollection, rememberCollection } from '@/posts/usePosts';
import { useTheme } from '@/theme/useTheme';

import { Icon } from '../feed/Icon';
import { CollectionCover, postsIn } from './CollectionCover';
import { useNamePrompt } from './useNamePrompt';

const COLUMNS = 2;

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

/**
 * Your collections, two to a row under the calendar: each one's cover, name and how many posts are in it. Tap one to open
 * it; hold it to rename or delete it. The first square starts a new one; posts are added to them from a post's menu. After
 * yours come the premade ones ("This past week"), which open the same but can't be changed.
 */
export function CollectionGrid({ collections, premade, posts }: { collections: Collection[]; premade: Collection[]; posts: Post[] }) {
  const { colors, space, type } = useTheme();
  const { width } = useWindowDimensions();
  const byId = useMemo(() => new Map(posts.map((p) => [p.id, p])), [posts]);
  const { ask, prompt } = useNamePrompt();
  const gap = space[4];
  // The same margins as the calendar above it.
  const margin = PAD - space[2];
  const size = (width - margin * 2 - gap * (COLUMNS - 1)) / COLUMNS;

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

  return (
    <View style={{ paddingHorizontal: margin, paddingTop: space[4], gap: space[4] }}>
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap }}>
        <Pressable
          onPress={newCollection}
          accessibilityRole="button"
          accessibilityLabel="New collection"
          style={({ pressed }) => ({ width: size, gap: space[2], opacity: pressed ? 0.7 : 1 })}
        >
          <View
            style={{
              width: size,
              height: size,
              borderRadius: RADIUS,
              borderCurve: 'continuous',
              borderWidth: 1,
              borderStyle: 'dashed',
              borderColor: colors.onBoardMuted,
              alignItems: 'center',
              justifyContent: 'center',
            }}
          >
            <Icon ios="plus" material="add" size={24} color={colors.onBoardMuted} />
          </View>
          <RNText style={[type.widgetText, { color: colors.onBoardMuted }]}>New Collection</RNText>
        </Pressable>
        {[...collections, ...premade].map((c) => {
          const inIt = postsIn(c, byId);
          return (
            <Pressable
              key={c.id}
              onPress={() => open(c.id)}
              onLongPress={c.smart ? undefined : () => manage(c)}
              delayLongPress={350}
              accessibilityRole="button"
              accessibilityLabel={`${c.name}, ${inIt.length} ${inIt.length === 1 ? 'item' : 'items'}`}
              style={({ pressed }) => ({ width: size, gap: space[2], opacity: pressed ? 0.7 : 1 })}
            >
              <CollectionCover posts={inIt} size={size} radius={RADIUS} cover={c.cover} />
              <View style={{ gap: 2 }}>
                <RNText numberOfLines={1} style={[type.widgetText, { color: colors.onBoard }]}>
                  {c.name}
                </RNText>
                <RNText style={[type.widgetCaption, { color: colors.onBoardMuted }]}>
                  {inIt.length} {inIt.length === 1 ? 'item' : 'items'}
                </RNText>
              </View>
            </Pressable>
          );
        })}
      </View>
      {prompt}
    </View>
  );
}
