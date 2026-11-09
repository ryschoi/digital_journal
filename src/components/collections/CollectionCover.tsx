import { Image } from 'expo-image';
import { StyleSheet, Text as RNText, View } from 'react-native';

import { textOf, type Collection, type CoverPick, type Post } from '@/posts/types';
import { useTheme } from '@/theme/useTheme';

import { Icon } from '../feed/Icon';
import { photoUri } from '../feed/PostView';

/** Song covers come from the web: they fade in when first fetched, not when drawn again from the cache. */
const ARTWORK_FADE = { duration: 150, skipOnCacheHit: 'all' } as const;

/** A collection's posts that still exist, newest first. (A deleted post's id stays in its collections until they're next changed.) */
export function postsIn(collection: Collection, byId: Map<string, Post>): Post[] {
  return collection.postIds
    .map((id) => byId.get(id))
    .filter((p): p is Post => p !== undefined)
    .sort((a, b) => b.createdAt - a.createdAt);
}

/** A picture a collection's cover can be: one of its photos, or a song's album cover. */
export type CoverChoice = { key: string; pick: CoverPick; uri: string; song: boolean };

/** Every picture in `posts` (newest first) that can be a cover: each photo, and each song's album cover, newest first. */
export function coverChoices(posts: Post[]): CoverChoice[] {
  return posts.flatMap((p): CoverChoice[] => {
    if (p.kind === 'photo') return p.photos.map((photo, i) => ({ key: `${p.id}-${i}`, pick: { postId: p.id, photo: i }, uri: photoUri(photo), song: false }));
    if (p.kind === 'song' && p.song.artworkUrl) return [{ key: p.id, pick: { postId: p.id }, uri: p.song.artworkUrl, song: true }];
    return [];
  });
}

const samePick = (a: CoverPick, b: CoverPick) => a.postId === b.postId && (a.photo ?? 0) === (b.photo ?? 0);

/** The picture on the cover: the one chosen, if it's still there, or else the newest. Undefined if there are no pictures. */
export function coverOf(choices: CoverChoice[], cover: CoverPick | undefined): CoverChoice | undefined {
  return (cover && choices.find((c) => samePick(c.pick, cover))) || choices[0];
}

/**
 * A collection's cover: the picture chosen for it (`cover`, a photo or a song's album cover), if it's still there;
 * otherwise the newest picture in it; failing that, the words of its newest note; failing that (it's empty), a stack symbol.
 * Square, `size` across.
 */
export function CollectionCover({ posts, size, radius, cover }: { posts: Post[]; size: number; radius: number; cover?: CoverPick }) {
  const { colors, type } = useTheme();
  const shown = coverOf(coverChoices(posts), cover);
  const uri = shown?.uri;
  const words = uri ? null : posts.map(textOf).find((t) => t.trim().length > 0);
  return (
    <View
      style={{
        width: size,
        height: size,
        borderRadius: radius,
        borderCurve: 'continuous',
        overflow: 'hidden',
        backgroundColor: colors.widgetFill,
        alignItems: 'center',
        justifyContent: 'center',
      }}
    >
      {uri ? (
        <Image source={{ uri }} contentFit="cover" style={StyleSheet.absoluteFill} transition={shown?.song ? ARTWORK_FADE : undefined} />
      ) : words ? (
        <RNText numberOfLines={Math.max(1, Math.floor((size - 24) / 16))} style={[type.postCaption, { color: colors.onBoardMuted, padding: 12, alignSelf: 'stretch' }]}>
          {words}
        </RNText>
      ) : (
        <Icon ios="square.stack" material="stacks" size={Math.min(28, size / 3)} color={colors.onBoardMuted} />
      )}
    </View>
  );
}
