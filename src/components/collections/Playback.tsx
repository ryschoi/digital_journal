import * as Haptics from 'expo-haptics';
import { Image } from 'expo-image';
import { StatusBar } from 'expo-status-bar';
import { memo, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Text as RNText, useWindowDimensions, View } from 'react-native';
import { GestureDetector, useExclusiveGestures, useLongPressGesture, usePanGesture, useTapGesture } from 'react-native-gesture-handler';
import Animated, {
  cancelAnimation,
  Easing,
  FadeIn,
  FadeOut,
  runOnJS,
  useAnimatedStyle,
  useDerivedValue,
  useSharedValue,
  withSequence,
  withTiming,
  type SharedValue,
} from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import type { MapSpot } from '@/components/calendar/PhotoMap';
import { CircleButton } from '@/components/feed/CircleButton';
import { Icon } from '@/components/feed/Icon';
import { photoUri, whenOf } from '@/components/feed/PostView';
import type { Frame } from '@/posts/playback';
import { useTheme } from '@/theme/useTheme';

/** How long things take to fade in or out (the song, the shade under the words). */
const FADE_MS = 1100;
/** At the end, how long it rests on all of them, pulled back, before handing back to the map. */
const END_HOLD_MS = 900;
/** How long the camera takes to travel from one photo to the next, and to pull back to all of them at the end. */
const TRAVEL_MS = 1500;
const TRAVEL = { duration: TRAVEL_MS, easing: Easing.inOut(Easing.cubic) };
const OVERVIEW = { duration: 2000, easing: Easing.inOut(Easing.cubic) };
/** How far it pulls back half way between two photos, so travelling feels like a breath out and in, not a slide. */
const TRAVEL_DIP = 0.12;
/** How much further in it eases while each photo's shown. */
const LINGER_ZOOM = 0.05;
/** What's written fades in once the camera's nearly arrived. */
const WORDS_AFTER_MS = TRAVEL_MS * 0.7;
const WORDS_IN_MS = 900;
/** How much of the screen the photo being shown takes, at most, across and down; and how far down the screen its middle is. */
const FOCUS_WIDE = 0.66;
const FOCUS_TALL = 0.46;
const FOCUS_DOWN = 0.42;
/** How much of the screen all of them take, pulled back (as the map opens, about). */
const OVERVIEW_WIDE = 0.9;
const OVERVIEW_TALL = 0.62;
/** How much the photos already passed still show, and the ones still to come. */
const PAST = 0.38;
const AHEAD = 0.14;
/** How many photos either side of the one shown are drawn at full size; further off, they're drawn small (they're off screen). */
const SHARP_NEAR = 3;
/** How much of the screen, from the left, a tap goes back rather than on; and how long a press is held to pause. */
const BACK_ZONE = 1 / 3;
const HOLD_MS = 220;
/** How far a swipe goes to turn to the next or last photo, or down to close. */
const SWIPE = 40;
const SWIPE_CLOSE = 90;
/** The shade behind the words at the bottom, so they read over the photos. */
const SHADE_HEIGHT = 0.4;

type Camera = { x: number; y: number; zoom: number };

/**
 * One photo, where the map puts it (`spot`), drawn for where the camera is. The one being shown grows (`grow`, as photos do
 * in the middle of the map) and shows fully; ones already passed stay, dimmer; the next comes up as the camera heads for it,
 * and later ones wait, faint. Pulled back (`overview`), all of them show, as they are on the map. It's laid out `full` times
 * its map size and shrunk from there, so the ones near the camera are always sharp.
 */
const Spot = memo(function Spot({
  frame,
  spot,
  i,
  grow,
  full,
  camera,
  pos,
  overview,
  middle,
}: {
  frame: Frame;
  spot: MapSpot;
  i: number;
  grow: number;
  full: number;
  camera: SharedValue<Camera>;
  pos: SharedValue<number>;
  overview: SharedValue<number>;
  middle: { x: number; y: number };
}) {
  const w = spot.width * full;
  const h = spot.height * full;
  const style = useAnimatedStyle(() => {
    const c = camera.value;
    const p = pos.value;
    const o = overview.value;
    const focus = Math.max(0, 1 - Math.abs(p - i)) * (1 - o);
    const grown = 1 + (grow - 1) * focus;
    const x = middle.x + (spot.x - c.x) * c.zoom;
    const y = middle.y + (spot.y - c.y) * c.zoom;
    const shown = i <= p ? PAST + (1 - PAST) * focus : Math.max(AHEAD, 1 - (i - p));
    const opacity = shown + (1 - shown) * o;
    return {
      opacity,
      transform: [{ translateX: x - w / 2 }, { translateY: y - h / 2 }, { scale: (grown * c.zoom) / full }],
    };
  });
  return (
    <Animated.View pointerEvents="none" style={[{ position: 'absolute', left: 0, top: 0, width: w, height: h }, style]}>
      <Image source={{ uri: photoUri(frame.photo) }} contentFit="cover" style={{ flex: 1 }} />
    </Animated.View>
  );
});

/** What was written then, and when, fading in at the bottom as the camera arrives at its photo. */
function Words({ frame, bottom }: { frame: Frame; bottom: number }) {
  const { colors, space, type } = useTheme();
  return (
    <Animated.View
      entering={FadeIn.delay(WORDS_AFTER_MS).duration(WORDS_IN_MS)}
      exiting={FadeOut.duration(400)}
      pointerEvents="none"
      style={{ position: 'absolute', left: space[5], right: space[5], bottom, gap: space[3] }}
    >
      {frame.words.map((w, i) => (
        <RNText key={i} style={[type.reading, { color: colors.onBoard }]}>
          {w}
        </RNText>
      ))}
      <RNText style={[type.postTime, { color: colors.onBoardMuted }]}>{whenOf(frame.at)}</RNText>
    </Animated.View>
  );
}

/** The song playing by then, along the top, changing over as the song does. */
function NowPlaying({ frame, top }: { frame: Frame | undefined; top: number }) {
  const { colors, space, type } = useTheme();
  const song = frame?.song;
  if (!song) return null;
  return (
    <Animated.View
      key={song.url}
      entering={FadeIn.duration(FADE_MS)}
      exiting={FadeOut.duration(FADE_MS)}
      pointerEvents="none"
      style={{ position: 'absolute', top, left: space[5], right: 72, flexDirection: 'row', alignItems: 'center', gap: space[2] }}
    >
      {song.artworkUrl ? (
        <Image source={{ uri: song.artworkUrl }} style={{ width: 28, height: 28, borderRadius: 4 }} />
      ) : (
        <Icon ios="music.note" material="music_note" size={16} color={colors.onBoardMuted} />
      )}
      <RNText numberOfLines={1} style={[type.widgetCaption, { color: colors.onBoardMuted, flexShrink: 1 }]}>
        {[song.title, song.artist].filter(Boolean).join(' · ')}
      </RNText>
    </Animated.View>
  );
}

/**
 * A collection played back over its map, hands free, from a photo tapped there (`start`). It opens on the whole of it, as
 * the map does, its photos where they are there (`spots`, by frame key), then the camera flies in to that photo and on
 * through the rest of them in order, oldest to newest. Each one grows as it's reached, with what was written then (see
 * `framesOf` for what's said over them, and which song); the ones passed stay around it, dimmer, and the ones to come wait,
 * faint. At the end it pulls back to all of them again and hands back to the map (`onClose`). Tap the right of the screen
 * for the next photo and the left for the last (or swipe sideways), and hold to pause; swipe down, or ✕, to stop.
 */
export function Playback({
  frames,
  spots: spotsByKey,
  grow,
  start,
  onClose,
}: {
  frames: Frame[];
  spots: ReadonlyMap<string, MapSpot>;
  /** How much bigger the photo being shown is drawn, as in the middle of the map (and which its layout keeps room for). */
  grow: number;
  start: number;
  onClose: () => void;
}) {
  const { colors, space } = useTheme();
  const insets = useSafeAreaInsets();
  const { width, height } = useWindowDimensions();
  // `frames.length` is the end.
  const [index, setIndex] = useState(start);
  const [paused, setPaused] = useState(false);
  const atEnd = index >= frames.length;
  const frame = index >= 0 && !atEnd ? frames[index] : undefined;
  const n = frames.length;

  // Where each is on the map, in the order they play.
  const spots = useMemo(
    () => frames.map((f) => spotsByKey.get(f.key) ?? { key: f.key, x: 0, y: 0, width: 1, height: 1 }),
    [frames, spotsByKey],
  );
  const middle = useMemo(() => ({ x: width / 2, y: height * FOCUS_DOWN }), [width, height]);
  // How far in the camera is at each photo, for it to take its share of the screen once it's grown; how far in at the end,
  // for all of them to fit, and where their middle is then.
  const path = useMemo(() => {
    const xs = spots.map((s) => s.x);
    const ys = spots.map((s) => s.y);
    const zs = spots.map((s) => Math.min((width * FOCUS_WIDE) / (s.width * grow), (height * FOCUS_TALL) / (s.height * grow)));
    const left = Math.min(...spots.map((s) => s.x - s.width / 2));
    const right = Math.max(...spots.map((s) => s.x + s.width / 2));
    const top = Math.min(...spots.map((s) => s.y - s.height / 2));
    const bottom = Math.max(...spots.map((s) => s.y + s.height / 2));
    const whole = {
      x: (left + right) / 2,
      y: (top + bottom) / 2,
      zoom: Math.min((width * OVERVIEW_WIDE) / Math.max(1, right - left), (height * OVERVIEW_TALL) / Math.max(1, bottom - top), ...zs),
    };
    return { xs, ys, zs, whole };
  }, [spots, width, height, grow]);
  // The photos near the camera are laid out as big as they're ever drawn (grown, at the furthest in it goes); the rest only
  // as big as they are pulled back.
  const full = grow * Math.max(...path.zs) * (1 + LINGER_ZOOM);
  const small = path.whole.zoom;

  // Where the camera is along the photos (2.5 is half way from the third to the fourth); how far it's pulled back to all of
  // them (as it opens, and at the end); and how far it's eased in on the one it's at.
  const pos = useSharedValue(start);
  const overview = useSharedValue(1);
  const linger = useSharedValue(0);
  const camera = useDerivedValue<Camera>(() => {
    const { xs, ys, zs, whole } = path;
    const p = Math.min(Math.max(pos.value, 0), n - 1);
    const a = Math.floor(p);
    const b = Math.min(a + 1, n - 1);
    const f = p - a;
    const x = xs[a] + (xs[b] - xs[a]) * f;
    const y = ys[a] + (ys[b] - ys[a]) * f;
    const zoom = (zs[a] + (zs[b] - zs[a]) * f) * (1 - TRAVEL_DIP * Math.sin(Math.PI * f)) * (1 + LINGER_ZOOM * linger.value);
    const o = overview.value;
    return { x: x + (whole.x - x) * o, y: y + (whole.y - y) * o, zoom: zoom + (whole.zoom - zoom) * o };
  });

  // How far through the one showing it is, 0 to 1, for moving on (when it gets to 1) and the line along the top.
  const clock = useSharedValue(0);
  const go = useCallback((to: number) => setIndex(Math.max(0, Math.min(frames.length, to))), [frames.length]);
  const advance = useCallback(() => setIndex((i) => (i < frames.length ? i + 1 : i)), [frames.length]);
  // A light tick as each photo comes in.
  useEffect(() => {
    if (index >= 0 && index < frames.length) void Haptics.selectionAsync();
  }, [index, frames.length]);

  // Each one's time starts from the beginning (the journey to it, then its own); pausing holds it, and carrying on finishes
  // it. How long it's been going is kept here rather than read back from `clock`: read straight after it's reset, that can
  // still say where the last one finished (1), which left no time at all for the next.
  const timedIndex = useRef<number | null>(null);
  const elapsed = useRef(0);
  useEffect(() => {
    if (timedIndex.current !== index) {
      timedIndex.current = index;
      elapsed.current = 0;
      cancelAnimation(clock);
      clock.set(0);
    }
    if (paused || atEnd) return;
    const total = TRAVEL_MS + frames[index].ms;
    const startedAt = Date.now();
    clock.set(
      withTiming(1, { duration: Math.max(0, total - elapsed.current), easing: Easing.linear }, (done) => {
        if (done) runOnJS(advance)();
      }),
    );
    return () => {
      elapsed.current += Date.now() - startedAt;
      cancelAnimation(clock);
    };
  }, [index, paused, atEnd, frames, clock, advance]);

  // The camera: off to the next photo (flying in from all of them, to the first), then easing in on it while it's shown; or
  // pulling back to all of them at the end, and resting there a moment before handing back to the map. Held, everything stops
  // where it is.
  const movedFor = useRef<number | null>(null);
  useEffect(() => {
    if (paused) {
      cancelAnimation(pos);
      cancelAnimation(overview);
      cancelAnimation(linger);
      return;
    }
    const target = Math.min(index, n - 1);
    const stay = frame ? frame.ms : 0;
    const fresh = movedFor.current !== index;
    movedFor.current = index;
    pos.set(withTiming(target, TRAVEL));
    overview.set(withTiming(atEnd ? 1 : 0, atEnd ? OVERVIEW : TRAVEL));
    linger.set(
      fresh
        ? withSequence(withTiming(0, TRAVEL), withTiming(1, { duration: stay, easing: Easing.linear }))
        : withTiming(1, { duration: stay * (1 - linger.get()), easing: Easing.linear }),
    );
  }, [index, paused, atEnd, n, frame, pos, overview, linger]);
  useEffect(() => {
    if (!atEnd || paused) return;
    const done = setTimeout(onClose, OVERVIEW.duration + END_HOLD_MS);
    return () => clearTimeout(done);
  }, [atEnd, paused, onClose]);

  // Tap the right of the screen for the next one, the left third for the last, as with stories; it carries on playing from
  // there. Hold anywhere to pause, for as long as it's held.
  const tap = useTapGesture({
    onDeactivate: (e) => {
      'worklet';
      if (e.canceled) return;
      // Once it's pulled back at the end, a tap goes straight back to the map.
      if (index >= n) runOnJS(onClose)();
      else runOnJS(go)(e.x < width * BACK_ZONE ? index - 1 : index + 1);
    },
  });
  const holding = useSharedValue(false);
  const hold = useLongPressGesture({
    minDuration: HOLD_MS,
    maxDistance: 20,
    onActivate: () => {
      'worklet';
      holding.set(true);
      runOnJS(setPaused)(true);
    },
    onFinalize: () => {
      'worklet';
      if (!holding.value) return;
      holding.set(false);
      runOnJS(setPaused)(false);
    },
  });
  const swipe = usePanGesture({
    activeOffsetX: [-15, 15],
    activeOffsetY: [-15, 15],
    onDeactivate: (e) => {
      'worklet';
      const { translationX: dx, translationY: dy } = e;
      if (Math.abs(dx) > Math.abs(dy)) {
        if (dx < -SWIPE) runOnJS(go)(index + 1);
        else if (dx > SWIPE) runOnJS(go)(index - 1);
      } else if (dy > SWIPE_CLOSE) runOnJS(onClose)();
    },
  });
  const gestures = useExclusiveGestures(swipe, hold, tap);

  const along = useAnimatedStyle(() => ({
    width: n === 0 ? 0 : (width * Math.max(0, Math.min(n, index + clock.value))) / n,
  }));

  return (
    <View style={{ flex: 1, backgroundColor: colors.board }}>
      <StatusBar hidden />
      <GestureDetector gesture={gestures}>
        <View style={{ flex: 1 }}>
          <View pointerEvents="none" style={{ position: 'absolute', inset: 0 }}>
            {frames.map((f, i) => (
              <Spot
                key={f.key}
                frame={f}
                spot={spots[i]}
                i={i}
                grow={grow}
                full={Math.abs(i - Math.min(index, n - 1)) <= SHARP_NEAR ? full : small}
                camera={camera}
                pos={pos}
                overview={overview}
                middle={middle}
              />
            ))}
          </View>

          {/* The words read over a shade at the bottom. */}
          {frame?.words.length ? (
            <Animated.View
              entering={FadeIn.duration(FADE_MS)}
              exiting={FadeOut.duration(FADE_MS)}
              pointerEvents="none"
              style={{
                position: 'absolute',
                left: 0,
                right: 0,
                bottom: 0,
                height: height * SHADE_HEIGHT,
                backgroundImage: `linear-gradient(to top, ${colors.board}, transparent)`,
              }}
            />
          ) : null}
          {frame ? <Words key={frame.key} frame={frame} bottom={insets.bottom + space[7]} /> : null}

          <NowPlaying frame={frame} top={insets.top + space[6] + 6} />
        </View>
      </GestureDetector>

      {/* The way out, always there. */}
      <View style={{ position: 'absolute', top: insets.top + space[6], right: space[4] }}>
        <CircleButton systemImage="xmark" materialIcon="close" label="Stop" onPress={onClose} />
      </View>

      {/* Held: how far through it is. */}
      {paused ? (
        <Animated.View
          entering={FadeIn.duration(200)}
          exiting={FadeOut.duration(200)}
          pointerEvents="none"
          style={{ position: 'absolute', top: insets.top, left: 0, right: 0, height: 2, backgroundColor: colors.widgetFill }}
        >
          <Animated.View style={[{ height: 2, backgroundColor: colors.onBoard }, along]} />
        </Animated.View>
      ) : null}
    </View>
  );
}
