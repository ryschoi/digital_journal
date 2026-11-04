import { Image } from 'expo-image';
import { StyleSheet, Text as RNText, View } from 'react-native';

import { textOf, type Collection, type Post } from '@/posts/types';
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

/**
 * A collection's cover: the newest picture in it (a photo, or a song's cover); failing that, the words of its newest note;
 * failing that (it's empty), a stack symbol. Square, `size` across.
 */
export function CollectionCover({ posts, size, radius }: { posts: Post[]; size: number; radius: number }) {
  const { colors, type } = useTheme();
  const pictured = posts.find((p) => p.kind === 'photo' || (p.kind === 'song' && p.song.artworkUrl));
  const uri = pictured?.kind === 'photo' ? photoUri(pictured.photos[0]) : pictured?.kind === 'song' ? pictured.song.artworkUrl : undefined;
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
        <Image source={{ uri }} contentFit="cover" style={StyleSheet.absoluteFill} transition={pictured?.kind === 'song' ? ARTWORK_FADE : undefined} />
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
