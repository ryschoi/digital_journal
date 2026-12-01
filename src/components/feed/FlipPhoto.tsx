import { useEffect } from 'react';
import { Pressable, useWindowDimensions, View } from 'react-native';
import { Image } from 'expo-image';
import Animated, { Easing, useAnimatedStyle, useSharedValue, withDelay, withTiming } from 'react-native-reanimated';

import type { Post } from '@/posts/types';
import { useTheme } from '@/theme/useTheme';

import { PhotosTopline, photoUri, PostCaption, whenOf } from './PostView';

const FLIP = { duration: 600, easing: Easing.inOut(Easing.cubic) };
const FLIP_DELAY_MS = 350;
const SIDE_PAD = 24;

/**
 * TEMPORARY: a photo tapped on the posts map opens big over it, then flips over to show its song and caption. Tap anywhere to close.
 * Replaces the glide into the feed (see MapFeed's `openPost`); delete this and that branch to bring the glide back.
 */
type PhotoPost = Extract<Post, { kind: 'photo' }>;

export function FlipPhoto({ post, photo, onClose }: { post: PhotoPost; photo: number; onClose: () => void }) {
  const { colors } = useTheme();
  const { width } = useWindowDimensions();
  const shown = post.photos[photo] ?? post.photos[0];
  const cardWidth = width - SIDE_PAD * 2;
  // Square-ish photos fill the width; tall ones are held to a sensible height.
  const cardHeight = Math.min((cardWidth * shown.height) / shown.width, cardWidth * 1.4);
  const appear = useSharedValue(0);
  const turn = useSharedValue(0);
  useEffect(() => {
    appear.set(withTiming(1, { duration: 220 }));
    turn.set(withDelay(FLIP_DELAY_MS, withTiming(1, FLIP)));
  }, [appear, turn]);
  const backdrop = useAnimatedStyle(() => ({ opacity: appear.value }));
  const front = useAnimatedStyle(() => ({
    transform: [{ perspective: 1200 }, { scale: 0.92 + 0.08 * appear.value }, { rotateY: `${turn.value * 180}deg` }],
  }));
  const back = useAnimatedStyle(() => ({
    transform: [{ perspective: 1200 }, { scale: 0.92 + 0.08 * appear.value }, { rotateY: `${turn.value * 180 - 180}deg` }],
  }));
  const face = { position: 'absolute', width: cardWidth, height: cardHeight, backfaceVisibility: 'hidden', borderRadius: 12, overflow: 'hidden' } as const;
  const note = post.note?.trim() ?? '';

  return (
    <Pressable onPress={onClose} accessibilityRole="button" accessibilityLabel="Close photo" style={{ position: 'absolute', top: 0, left: 0, right: 0, bottom: 0 }}>
      <Animated.View style={[{ position: 'absolute', top: 0, left: 0, right: 0, bottom: 0, backgroundColor: colors.board }, backdrop]} />
      <View style={{ flex: 1, alignItems: 'center', justifyContent: 'center' }}>
        <View style={{ width: cardWidth, height: cardHeight }}>
          <Animated.View style={[face, front]}>
            <Image source={{ uri: photoUri(shown) }} contentFit="cover" style={{ width: '100%', height: '100%' }} />
          </Animated.View>
          <Animated.View style={[face, back, { backgroundColor: colors.widgetFill, padding: 16, justifyContent: 'center' }]}>
            <PhotosTopline post={post} />
            {note ? <PostCaption text={note} flush /> : null}
            <PostCaption text="" time={whenOf(post.createdAt)} flush compact />
          </Animated.View>
        </View>
      </View>
    </Pressable>
  );
}
