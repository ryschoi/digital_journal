import { useCallback, useEffect, useImperativeHandle, useMemo, useRef, useState, type Ref } from 'react';
import { StyleSheet, useWindowDimensions, View, type ScrollViewInstance } from 'react-native';
import { GestureDetector, ScrollView, usePanGesture, useTapGesture, useExclusiveGestures } from 'react-native-gesture-handler';
import Animated, { Extrapolation, interpolate, runOnJS, useAnimatedStyle, useSharedValue, withSpring } from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { useHeaderHeight } from '@/components/BoardHeader';
import { FadeTop } from '@/components/FadeTop';
import { READABLE, TopBlur } from '@/components/TopBlur';
import type { SongInfo } from '@/posts/song';
import type { Post } from '@/posts/types';
import { useTheme } from '@/theme/useTheme';

import { Icon } from '../feed/Icon';
import { countsOf, linerPosts, PeekRow, Tracklist } from './LinerNotesContent';

/** How much of the sheet shows while it's down: the row of covers and counts. */
const PEEK = 72;
/** How far the closed sheet's line sits below the top of the sheet. */
const PEEK_DOWN = 16;
/** How much of the screen the sheet takes when it's first opened. Dragged further, it goes up to just under the header. */
const OPEN_SHARE = 0.5;
/** All the way up, how far below the header its top edge stops. */
const UNDER_HEADER = 8;
/** How much of the top of the sheet the handle takes for dragging, its pill a little way down it. */
const HANDLE_ZONE = 48;
/** How tall the line with the song playing (or the counts) is, up top, under the handle. */
const NOW_ROW = 28;
/** Extra room between the handle and that line. */
const NOW_TOP = 16;
/** How far above the sheet its blur reaches, fading out. */
const BLUR_FADE = 72;
/** How far inside the sheet's top edge the blur and its darkening start to fade, so the edge is soft rather than a line. */
const FADE_INTO = 40;
/** A fling faster than this goes on to the next height, whichever way it was going. */
const FLING = 600;
const SPRING = { damping: 22, stiffness: 220, mass: 0.8 };

export type LinerNotesProps = {
  posts: Post[];
  /** The song whose preview is playing, shown (with sound bars) where the counts are while the sheet's down. */
  playing?: SongInfo | null;
  /** A song in the list tapped: it plays in the map's playback. */
  onPlay: (song: SongInfo) => void;
  /** A song or note was held, to take it out of the collection. */
  onHold: (postId: string) => void;
  /** Whether it's on screen. Hidden, it hears `onDismiss` once it's gone, so whatever's next can show. */
  visible: boolean;
  onDismiss: () => void;
  /** Hears it come up off the bottom (or go back down), so what sits over the bottom of the screen can get out of its way. */
  onOpen?: (open: boolean) => void;
  /** Where it starts out, when it's first put on screen. Down, unless said. */
  initial?: Detent;
  ref?: Ref<LinerNotesHandle>;
};

/** Where it rests: down to the covers and counts, halfway up, or all the way up. */
export type Detent = 'closed' | 'half' | 'full';

export type LinerNotesHandle = {
  /** Puts it back down, if it's up: for a tap on the map above it. */
  close: () => void;
};

/**
 * A collection's songs and notes, as a record's liner notes, in a sheet over the bottom of its map. It has no background of
 * its own: the map blurs behind it, the blur fading out just above its top edge, as under the feed's dates. Down, it shows
 * the songs' covers stacked up and how many songs and notes; drag it up, or tap it, and it comes halfway up the screen with
 * a faint handle and the soundtrack and the notes, which scroll. Only dragging the handle up (or tapping it) takes it nearly
 * to the top. The map above it still moves while it's up. Swipe down on the list (at its top) or drag the handle to bring it
 * back down, or tap the map, which calls `close` on `ref`, to put it away. Nothing shows if there are neither songs nor notes.
 */
export function LinerNotes({ posts, playing, onPlay, onHold, visible, onDismiss, onOpen, initial = 'closed', ref }: LinerNotesProps) {
  const { colors, space } = useTheme();
  const insets = useSafeAreaInsets();
  const headerHeight = useHeaderHeight();
  const { height: screen } = useWindowDimensions();
  // The sheet is the soundtrack alone: a collection's notes are on its map, among the photos.
  const songs = useMemo(() => linerPosts(posts).songs, [posts]);
  const notes = useMemo(() => [], []);

  // The sheet is as tall as it is all the way up; lower down, it's pushed down off the bottom of the screen.
  const height = screen - headerHeight - UNDER_HEADER;
  const peek = PEEK + insets.bottom;
  // How far down the sheet is pushed at each height: 0 all the way up, `half` halfway, `closed` down to the covers.
  const half = height - Math.round(screen * OPEN_SHARE);
  const closed = height - peek;
  // How much of the blur, from the bottom, is at full strength: up to a little inside the sheet's top edge.
  const solid = (height - FADE_INTO) / (height + BLUR_FADE);
  const offset = useSharedValue(initial === 'full' ? 0 : initial === 'half' ? half : closed);
  const [detent, setDetent] = useState<Detent>(initial);
  const open = detent !== 'closed';
  useEffect(() => {
    onOpen?.(open);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open]);
  // Where it's resting (its offset): a drag on the list never takes it higher than this, only the handle does.
  const restAt = useSharedValue(initial === 'full' ? 0 : initial === 'half' ? half : closed);
  // How far the list is scrolled: a swipe down only moves the sheet once it's at the top.
  const scrollY = useSharedValue(0);
  // Once it's all the way down, the list goes back to the top, so it opens there next time.
  const list = useRef<ScrollViewInstance>(null);
  const toTop = useCallback(() => {
    list.current?.scrollTo({ y: 0, animated: false });
    scrollY.set(0);
  }, [scrollY]);

  useImperativeHandle(
    ref,
    () => ({
      close: () => {
        if (!open) return;
        offset.set(
          withSpring(closed, SPRING, (done) => {
            if (done) runOnJS(toTop)();
          }),
        );
        restAt.set(closed);
        setDetent('closed');
      },
    }),
    [open, closed, offset, restAt, toTop],
  );

  // Nothing to animate away here: once it's hidden, it's gone.
  useEffect(() => {
    if (!visible) onDismiss();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [visible]);

  const settleAt = (to: number) => {
    'worklet';
    const at: Detent = to === 0 ? 'full' : to === half ? 'half' : 'closed';
    offset.set(
      withSpring(to, SPRING, (done) => {
        if (done && at === 'closed') runOnJS(toTop)();
      }),
    );
    restAt.set(to);
    runOnJS(setDetent)(at);
  };
  // Let go: a fling goes on to the next height the way it was going; otherwise it settles at the nearest. None higher than
  // `highest`, for a drag that mustn't take it further up.
  const release = (velocity: number, highest = 0) => {
    'worklet';
    const y = offset.value;
    const stops = [0, half, closed].filter((s) => s >= highest);
    if (Math.abs(velocity) > FLING) {
      const ahead = velocity < 0 ? stops.filter((s) => s < y - 1) : stops.filter((s) => s > y + 1);
      if (ahead.length) return settleAt(velocity < 0 ? Math.max(...ahead) : Math.min(...ahead));
    }
    settleAt(stops.reduce((best, s) => (Math.abs(s - y) < Math.abs(best - y) ? s : best)));
  };

  const drag = usePanGesture({
    activeOffsetY: [-6, 6],
    onUpdate: (e) => {
      'worklet';
      offset.set(Math.min(closed, Math.max(0, offset.value + e.changeY)));
    },
    onDeactivate: (e) => {
      'worklet';
      release(e.velocityY);
    },
  });
  // A tap on the covers opens it halfway.
  const tap = useTapGesture({
    onDeactivate: (e) => {
      'worklet';
      if (e.canceled) return;
      settleAt(half);
    },
  });
  const grab = useExclusiveGestures(drag, tap);
  // While it's up, the list scrolls (halfway or all the way up), and a swipe down on it, once it's scrolled to the top, brings
  // the sheet down with the finger (alongside the list's own scrolling, which doesn't bounce there, so the sheet moves
  // instead). It never takes the sheet higher than it's resting: only the handle does that.
  const pull = usePanGesture({
    enabled: open,
    activeOffsetY: [-6, 6],
    onUpdate: (e) => {
      'worklet';
      const rest = restAt.value;
      if (offset.value <= rest && (scrollY.value > 0 || e.changeY < 0)) return;
      offset.set(Math.min(closed, Math.max(rest, offset.value + e.changeY)));
    },
    onDeactivate: (e) => {
      'worklet';
      if (offset.value <= restAt.value) return;
      release(e.velocityY, restAt.value);
    },
  });
  // The handle: drag it to move the sheet any way, up to fill the screen or back down; tap it to go between halfway and all
  // the way up.
  const handleDrag = usePanGesture({
    enabled: open,
    activeOffsetY: [-4, 4],
    onUpdate: (e) => {
      'worklet';
      offset.set(Math.min(closed, Math.max(0, offset.value + e.changeY)));
    },
    onDeactivate: (e) => {
      'worklet';
      release(e.velocityY);
    },
  });
  const handleTap = useTapGesture({
    enabled: open,
    onDeactivate: (e) => {
      'worklet';
      if (e.canceled) return;
      settleAt(restAt.value === 0 ? half : 0);
    },
  });
  const handle = useExclusiveGestures(handleDrag, handleTap);

  // The blur and everything on it move together.
  const sheet = useAnimatedStyle(() => ({ transform: [{ translateY: offset.value }] }));
  // As it lifts, the covers and counts give way to the soundtrack and notes, which take their place at the top.
  // (Between halfway and down, which is where it opens and closes.)
  const between = (f: number) => {
    'worklet';
    return half + (closed - half) * f;
  };
  const peekRow = useAnimatedStyle(() => ({ opacity: interpolate(offset.value, [between(0.6), closed], [0, 1], Extrapolation.CLAMP) }));
  const content = useAnimatedStyle(() => ({ opacity: interpolate(offset.value, [between(0.4), between(0.85)], [1, 0], Extrapolation.CLAMP) }));

  if (!visible || (songs.length === 0 && notes.length === 0)) return null;

  return (
    <>
      <Animated.View pointerEvents="box-none" style={[{ position: 'absolute', left: 0, right: 0, bottom: 0, height: height + BLUR_FADE }, sheet]}>
        {/* Blurred behind the sheet, fading out gently from just inside its top edge to a little above it. */}
        {/* Darkened too, the same way, so its words stay readable over light photos. */}
        <TopBlur edge="bottom" height={height + BLUR_FADE} solid={solid} {...READABLE} />

        <View style={{ position: 'absolute', left: 0, right: 0, bottom: 0, height }}>
          <GestureDetector gesture={pull}>
            <Animated.View style={[StyleSheet.absoluteFill, content]} pointerEvents={open ? 'auto' : 'none'}>

              {/* Up, the same line as when it's down (the song playing, or the counts), at the top, under the handle. */}
              <View style={{ paddingTop: HANDLE_ZONE + NOW_TOP, height: HANDLE_ZONE + NOW_TOP + NOW_ROW }} pointerEvents="none">
                <PeekRow songs={songs} notes={notes} playing={playing} />
              </View>
              {/* What scrolls up fades out under the list's top edge rather than being cut off in a line. */}
              <FadeTop fade={FADE_INTO} height={height - HANDLE_ZONE - NOW_TOP - NOW_ROW} style={{ flex: 1 }}>
              <ScrollView
                ref={list}
                simultaneousWith={pull}
                bounces={false}
                onScroll={(e) => scrollY.set(e.nativeEvent.contentOffset.y)}
                scrollEventThrottle={16}
                // Starts below the list's own top fade, so the first song isn't faded until it's scrolled. Halfway, the bottom
                // of the list is off the bottom of the screen, so there's that much more room at its end to scroll it into view.
                contentContainerStyle={{
                  paddingTop: FADE_INTO,
                  paddingBottom: insets.bottom + space[6] + (detent === 'half' ? half : 0),
                }}
                showsVerticalScrollIndicator={false}
                scrollEnabled={open}
              >
                <Tracklist songs={songs} notes={notes} playing={playing} onPlay={onPlay} onHold={onHold} />
              </ScrollView>
              </FadeTop>
            </Animated.View>
          </GestureDetector>

          {/* A faint handle, once it's up, along the top of the sheet: the only way to take it higher. Over the list, where
              its top fades out anyway. */}
          <GestureDetector gesture={handle}>
            <Animated.View
              pointerEvents={open ? 'auto' : 'none'}
              accessible={open}
              accessibilityRole="adjustable"
              accessibilityLabel="Liner notes"
              accessibilityHint="Drag up to fill the screen, or down to put it away."
              style={[{ position: 'absolute', left: 0, right: 0, top: 0, height: HANDLE_ZONE }, content]}
            >
              <View style={{ position: 'absolute', top: space[6], alignSelf: 'center', width: 36, height: 5, borderRadius: 3, backgroundColor: colors.onBoardMuted, opacity: 0.4 }} />
            </Animated.View>
          </GestureDetector>

          {/* Down, the covers and counts: drag them up, or tap them, to open it. */}
          <GestureDetector gesture={grab}>
            <Animated.View
                pointerEvents={open ? 'none' : 'auto'}
                accessibilityElementsHidden={open}
                accessible={!open}
                accessibilityRole="button"
                accessibilityLabel={`Open liner notes: ${countsOf(songs, notes)}`}
                style={[{ position: 'absolute', left: 0, right: 0, top: PEEK_DOWN, height: PEEK, justifyContent: 'center' }, peekRow]}
              >
                <PeekRow songs={songs} notes={notes} playing={playing} trailing={<Icon ios="chevron.up" material="expand_less" size={16} color={colors.onBoardMuted} />} />
              </Animated.View>
          </GestureDetector>
        </View>
      </Animated.View>
    </>
  );
}
