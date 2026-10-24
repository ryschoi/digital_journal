import { Image } from 'expo-image';
import { useState } from 'react';
import { Linking, Platform, Pressable, ScrollView, StyleSheet, Text as RNText, View } from 'react-native';

import { RADIUS } from '@/components/BoardHeader';
import { useTheme } from '@/theme/useTheme';
import type { Photo, Post, PostContent } from '@/posts/types';
import type { SongInfo } from '@/posts/song';

import { Icon } from './Icon';

/** Photos are shown at their own shape, but no taller than 4:5 or wider than 1.91:1, as on Instagram. */
const TALLEST = 4 / 5;
const WIDEST = 1.91;
export const photoHeight = (photo: Photo, width: number) => width / Math.min(Math.max(photo.width / photo.height, TALLEST), WIDEST);

const uri = (p: Photo) => `data:image/jpeg;base64,${p.jpeg}`;

/** One photo, or several to swipe through, at the first one's shape, with dots for where you are. */
export function Photos({ photos, width }: { photos: Photo[]; width: number }) {
  const { colors } = useTheme();
  const [page, setPage] = useState(0);
  const height = photoHeight(photos[0], width);
  const frame = { width, height, borderRadius: RADIUS, overflow: 'hidden' as const, borderCurve: 'continuous' as const, backgroundColor: colors.widgetFill };
  if (photos.length === 1) {
    return (
      <View style={frame}>
        <Image source={{ uri: uri(photos[0]) }} contentFit="cover" style={StyleSheet.absoluteFill} transition={150} />
      </View>
    );
  }
  return (
    <View style={{ gap: 8 }}>
      <View style={frame}>
        <ScrollView
          horizontal
          pagingEnabled
          showsHorizontalScrollIndicator={false}
          onScroll={(e) => setPage(Math.round(e.nativeEvent.contentOffset.x / width))}
          scrollEventThrottle={64}
        >
          {photos.map((p, i) => (
            <Image key={i} source={{ uri: uri(p) }} contentFit="cover" style={{ width, height }} transition={150} />
          ))}
        </ScrollView>
      </View>
      <View style={{ flexDirection: 'row', justifyContent: 'center', gap: 5 }}>
        {photos.map((_, i) => (
          <View key={i} style={{ width: 5, height: 5, borderRadius: 2.5, backgroundColor: i === page ? colors.onBoard : colors.onBoardMuted, opacity: i === page ? 1 : 0.5 }} />
        ))}
      </View>
    </View>
  );
}

/** A song: its artwork, title and artist. Tapping it opens it in its app. */
export function SongCard({ song, onPress }: { song: SongInfo; onPress?: () => void }) {
  const { colors, type } = useTheme();
  return (
    <Pressable
      onPress={onPress}
      disabled={!onPress}
      accessibilityRole={onPress ? 'link' : undefined}
      accessibilityLabel={`${song.title}${song.artist ? `, ${song.artist}` : ''}`}
      style={({ pressed }) => ({
        flexDirection: 'row',
        alignItems: 'center',
        gap: 12,
        padding: 8,
        paddingRight: 16,
        borderRadius: RADIUS,
        borderCurve: 'continuous',
        backgroundColor: colors.widgetFill,
        opacity: pressed ? 0.7 : 1,
      })}
    >
      <View style={{ width: 64, height: 64, borderRadius: 10, overflow: 'hidden', backgroundColor: colors.widgetFill }}>
        {song.artworkUrl ? <Image source={{ uri: song.artworkUrl }} contentFit="cover" style={StyleSheet.absoluteFill} transition={150} /> : null}
      </View>
      <View style={{ flexShrink: 1, gap: 2 }}>
        <RNText numberOfLines={2} style={[type.label, { color: colors.onBoard }]}>
          {song.title}
        </RNText>
        {song.artist ? (
          <RNText numberOfLines={1} style={[type.small, { color: colors.onBoardMuted }]}>
            {song.artist}
          </RNText>
        ) : null}
      </View>
    </Pressable>
  );
}

/** What a post shows, without its time: the note, song or photos, then any note written with them. */
export function PostBody({ post, width }: { post: PostContent; width: number }) {
  const { colors, type } = useTheme();
  if (post.kind === 'note') {
    return (
      <View style={{ padding: 20, borderRadius: RADIUS, borderCurve: 'continuous', backgroundColor: colors.widgetFill }}>
        <RNText style={[type.reading, { color: colors.onBoard }]}>{post.text}</RNText>
      </View>
    );
  }
  return (
    <View style={{ gap: 10 }}>
      {post.kind === 'photo' ? <Photos photos={post.photos} width={width} /> : null}
      {post.kind === 'song' ? <SongCard song={post.song} onPress={() => void Linking.openURL(post.song.url)} /> : null}
      {post.note ? <RNText style={[type.body, { color: colors.onBoard, paddingHorizontal: 4 }]}>{post.note}</RNText> : null}
    </View>
  );
}

/**
 * A post in the feed, with the time it was posted and a menu (⋮) to edit or
 * delete it. Holding the post opens the same menu.
 */
export function PostView({ post, width, onActions }: { post: Post; width: number; onActions: (post: Post) => void }) {
  const { colors, type } = useTheme();
  const time = new Date(post.createdAt).toLocaleTimeString(undefined, { hour: 'numeric', minute: '2-digit' });
  return (
    <Pressable onLongPress={() => onActions(post)} delayLongPress={350} style={{ gap: 2 }}>
      <PostBody post={post} width={width} />
      <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingLeft: 4 }}>
        <RNText style={[type.small, { color: colors.onBoardMuted }]}>{time}</RNText>
        <Pressable
          onPress={() => onActions(post)}
          accessibilityRole="button"
          accessibilityLabel="Post options"
          hitSlop={8}
          style={({ pressed }) => ({ width: 32, height: 32, alignItems: 'center', justifyContent: 'center', opacity: pressed ? 0.5 : 1 })}
        >
          {/* SF Symbols' ellipsis lies flat, so it's stood up to match Android's. */}
          <View style={Platform.OS === 'ios' ? { transform: [{ rotate: '90deg' }] } : null}>
            <Icon ios="ellipsis" material="more_vert" size={16} color={colors.onBoardMuted} />
          </View>
        </Pressable>
      </View>
    </Pressable>
  );
}
