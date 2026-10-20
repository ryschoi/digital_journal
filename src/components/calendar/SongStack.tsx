import * as Haptics from 'expo-haptics';
import { useEffect, useMemo, useState } from 'react';
import { Linking, Pressable, Text as RNText, View } from 'react-native';
import Animated, {
  Extrapolation,
  interpolate,
  runOnJS,
  scrollTo,
  useAnimatedReaction,
  useAnimatedRef,
  useAnimatedScrollHandler,
  useAnimatedStyle,
  useDerivedValue,
  useSharedValue,
  type SharedValue,
} from 'react-native-reanimated';
import { scheduleOnUI } from 'react-native-worklets';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { WidgetView } from '@/components/today/WidgetView';
import { Text } from '@/components/ui';
import { parseDayKey, type EntryContent } from '@/entries/entries';
import { useTheme } from '@/theme/useTheme';
import { RADIUS, sizeOf } from '@/widgets/layout';
import type { SpotifyWidget } from '@/widgets/types';

import { CalendarHeader, PAD, SWITCHER_SPACE } from './CalendarHeader';

/** Each cover is a small song widget: just the album art. */
const COVER = sizeOf('small').width;
/** How far to scroll to bring the next song to the front. */
const STEP = 80;
/**
 * Drawn like an isometric picture, without perspective: each cover stands
 * upright, turned to face the bottom-left corner (its top and bottom edges slope
 * down to the right, and it's narrowed as if seen at an angle). The covers line
 * up along an axis that rises to the top right at the same angle.
 */
const ANGLE = 30;
const TURN = Math.cos((ANGLE * Math.PI) / 180);
const AXIS = { x: Math.cos((ANGLE * Math.PI) / 180), y: -Math.sin((ANGLE * Math.PI) / 180) };
/** The front song stands apart, this far along the axis from its neighbours; the rest are packed tight. */
const GAP = COVER * 0.75;
const PACKED = 14;
/** How many songs show on each side of the front one before the stacks fade out. */
const BEHIND = 14;
const BEFORE = 8;

/** How far along the axis a cover sits, `p` places from the front (negative: scrolled past, toward the bottom left). */
function along(p: number) {
  'worklet';
  const near = Math.min(Math.abs(p), 1);
  const far = Math.max(Math.abs(p) - 1, 0);
  return Math.sign(p) * (near * GAP + far * PACKED);
}

type Song = { widget: SpotifyWidget; day: string };

function StackedCover({
  song,
  index,
  scroll,
  at,
  front,
  isFront,
  onPress,
}: {
  song: Song;
  index: number;
  scroll: SharedValue<number>;
  /** Which song is at the front, in songs (fractional mid-scroll). */
  at: SharedValue<number>;
  /** Where the front cover's top-left sits, in the stack's own space. */
  front: { x: number; y: number };
  isFront: boolean;
  onPress: () => void;
}) {
  const { shadow } = useTheme();
  const style = useAnimatedStyle(() => {
    // How many places back this song is: 0 at the front, negative once it's been scrolled past.
    const p = index - at.value;
    const d = along(p);
    return {
      position: 'absolute',
      left: 0,
      top: 0,
      opacity: interpolate(p, [-BEFORE - 2, -BEFORE, BEHIND, BEHIND + 2], [0, 1, 1, 0], Extrapolation.CLAMP),
      transform: [
        // The covers live inside the scroll view, so they're held still against it.
        { translateY: scroll.value + front.y + d * AXIS.y },
        { translateX: front.x + d * AXIS.x },
        { skewY: `${ANGLE}deg` },
        { scaleX: TURN },
      ],
    };
  });
  return (
    <Animated.View style={[style, { boxShadow: shadow.high, borderRadius: RADIUS }]} >
      <Pressable
        onPress={onPress}
        accessibilityRole="button"
        accessibilityLabel={isFront ? `${song.widget.title}${song.widget.artist ? `, ${song.widget.artist}` : ''}` : undefined}
      >
        <WidgetView widget={{ ...song.widget, size: 'small' }} width={COVER} height={COVER} radius={RADIUS} />
      </Pressable>
    </Animated.View>
  );
}

/**
 * Every song added to any day, newest first, as covers standing in a row that
 * runs from the bottom left to the top right. The front song stands apart in
 * the middle; older ones are packed behind it, toward the top right, and ones
 * already scrolled past pile up toward the bottom left. Scroll to bring older
 * songs forward; tap the front one to open it in its app, or any other to bring it forward.
 */
export function SongStack({ days }: { days: EntryContent[] }) {
  const { colors, space, type } = useTheme();
  const insets = useSafeAreaInsets();
  const [size, setSize] = useState<{ width: number; height: number } | null>(null);

  // `days` is newest first.
  const songs = useMemo<Song[]>(
    () => days.flatMap((d) => d.widgets.filter((w): w is SpotifyWidget => w.kind === 'spotify').map((widget) => ({ widget, day: d.day }))),
    [days],
  );

  const ref = useAnimatedRef<Animated.ScrollView>();
  const scroll = useSharedValue(0);
  const onScroll = useAnimatedScrollHandler((e) => {
    scroll.set(e.contentOffset.y);
  });
  // It opens scrolled to the bottom, so dragging down (the way the covers move) brings older songs forward.
  const end = (songs.length - 1) * STEP;
  const at = useDerivedValue(() => (end - scroll.value) / STEP);
  // Match where the list opens, before its first scroll event.
  useEffect(() => {
    scroll.set(end);
  }, [end, scroll]);

  // The song at the front, for its caption and so the covers already scrolled past don't take taps.
  const [frontIndex, setFrontIndex] = useState(0);
  function frontChanged(i: number) {
    setFrontIndex(i);
    void Haptics.selectionAsync();
  }
  useAnimatedReaction(
    () => Math.min(Math.max(Math.round(at.value), 0), Math.max(songs.length - 1, 0)),
    (i, prev) => {
      if (prev !== null && i !== prev) runOnJS(frontChanged)(i);
    },
  );

  function bringForward(i: number) {
    scheduleOnUI(() => {
      'worklet';
      scrollTo(ref, 0, end - i * STEP, true);
    });
  }

  if (songs.length === 0) {
    return (
      <View style={{ flex: 1 }}>
        <CalendarHeader title={<RNText style={[type.boardDateStrong, { color: colors.onBoardMuted }]}>Songs</RNText>} />
        <Text style={{ color: colors.onBoardMuted, textAlign: 'center', paddingHorizontal: PAD, paddingTop: space[6] }}>
          Songs you add to your days will stack up here.
        </Text>
      </View>
    );
  }

  // The front cover sits in the middle, with the stacks running off toward the corners on either side.
  const front = size ? { x: size.width / 2 - COVER / 2, y: size.height * 0.55 - COVER / 2 } : { x: 0, y: 0 };
  const current = songs[Math.min(frontIndex, songs.length - 1)];

  return (
    <View style={{ flex: 1 }}>
      <CalendarHeader title={<RNText style={[type.boardDateStrong, { color: colors.onBoardMuted }]}>Songs</RNText>} />

      <View style={{ flex: 1, marginBottom: insets.bottom + SWITCHER_SPACE }} onLayout={(e) => setSize(e.nativeEvent.layout)}>
        {size ? (
          <Animated.ScrollView
            ref={ref}
            // Remount when songs are added or removed, so it starts at the bottom again.
            key={songs.length}
            contentOffset={{ x: 0, y: end }}
            onScroll={onScroll}
            scrollEventThrottle={16}
            showsVerticalScrollIndicator={false}
            snapToInterval={STEP}
            decelerationRate="fast"
            contentContainerStyle={{ height: size.height + (songs.length - 1) * STEP }}
          >
            {/* Oldest first, so newer covers are drawn over the ones behind them. */}
            {songs
              .map((song, index) => ({ song, index }))
              .reverse()
              .map(({ song, index }) => (
                <StackedCover
                  key={`${song.day}-${song.widget.id}`}
                  song={song}
                  index={index}
                  scroll={scroll}
                  at={at}
                  front={front}
                  isFront={index === frontIndex}
                  onPress={() => (index === frontIndex ? void Linking.openURL(song.widget.url) : bringForward(index))}
                />
              ))}
          </Animated.ScrollView>
        ) : null}

        {/* The front song's details, in the empty corner above the stack. */}
        <View pointerEvents="none" style={{ position: 'absolute', left: PAD, right: PAD, top: space[5], gap: 2 }}>
          <RNText numberOfLines={2} style={[type.widgetText, { color: colors.onBoard }]}>
            {current.widget.title}
          </RNText>
          {current.widget.artist ? (
            <RNText numberOfLines={1} style={[type.widgetCaption, { color: colors.onBoardMuted }]}>
              {current.widget.artist}
            </RNText>
          ) : null}
          <RNText style={[type.widgetCaption, { color: colors.onBoardMuted }]}>
            {parseDayKey(current.day).toLocaleDateString(undefined, { weekday: 'short', month: 'short', day: 'numeric' })}
          </RNText>
        </View>
      </View>
    </View>
  );
}
