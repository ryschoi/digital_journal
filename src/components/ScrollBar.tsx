import * as Haptics from "expo-haptics";
import { useMemo, useState } from "react";
import { StyleSheet, Text as RNText, View } from "react-native";
import { GestureDetector, usePanGesture } from "react-native-gesture-handler";
import Animated, {
  runOnJS,
  useAnimatedReaction,
  useAnimatedStyle,
  useDerivedValue,
  useSharedValue,
  withDelay,
  type SharedValue,
  withTiming,
} from "react-native-reanimated";

import { usePagerGesture } from "@/components/home/pager";
import { useTheme } from "@/theme/useTheme";

import { Glass } from "./feed/Glass";
import { Icon } from "./feed/Icon";

/** The handle's size, and how wide the area around it that catches a touch is. */
const HANDLE_WIDTH = 5;
const HANDLE_HEIGHT = 44;
const GRAB = 28;
/**
 * How wide the strip down the edge is that jumps to where it's touched (once the finger moves a little, so a tap there
 * doesn't), and how little that is. Narrow, so a post's ⋮ beside it is still reachable.
 */
const TRACK_GRAB = 16;
const JUMP_AFTER = 4;
/** The label beside the handle is no wider than this; longer words are cut short. */
const LABEL_WIDEST = 220;
/**
 * Where the Posts page's scroll bars run (the map's and the feed's), down the right edge: this far below the header, and
 * down to this far above the bottom of the screen (beside the + in the middle there, not above it).
 */
export const BAR_DROP = 24;
export const BAR_BOTTOM = 12;
/** How long the label stays after scrolling stops. */
const LINGER_MS = 1200;
/**
 * A mark: a small dot down the track. With marks, they're the handle: there's no bar, and the dot for where it is now is
 * a glass pill over the dots (as the app's buttons are), the dots under it drawn bigger as through a lens, moving from dot to dot as it's scrolled.
 */
const DOT = 3;
/** Where it is now: a glass pill, standing up along the track. */
const DOT_NOW = 12;
const DOT_NOW_LONG = 34;
/**
 * How much bigger the dots under the pill are drawn at its middle, as through a curved lens: towards its ends they're
 * drawn smaller and closer together, as round the edge of a bead, and the furthest in view only just show.
 */
const LENS = 2.2;
/** The smallest a dot's drawn (of its own size) near the pill's ends before it's left out. */
const LENS_EDGE = 0.5;

/** Where a dot `d` from the pill's middle is drawn in it, and how much it's scaled there (see LENS). */
function throughLens(d: number) {
  "worklet";
  const half = DOT_NOW_LONG / 2;
  const k = (LENS * Math.PI) / 2;
  const u = (d * k) / half;
  return { offset: half * (2 / Math.PI) * Math.atan(u), scale: LENS / (1 + u * u) };
}

/**
 * A dot as seen through the pill (see LENS), worked out each frame from where the pill's middle is (`centre`), so it flows
 * through the curve as the pill slides over it.
 */
function LensDot({ y, color, opacity, centre }: { y: number; color: string; opacity: number; centre: SharedValue<number> }) {
  const style = useAnimatedStyle(() => {
    const { offset, scale } = throughLens(y - centre.value);
    const size = DOT * scale;
    return {
      top: DOT_NOW_LONG / 2 + offset - size / 2,
      left: DOT_NOW / 2 - size / 2,
      width: size,
      height: size,
      borderRadius: size / 2,
      // Dimmer round the edge, and gone once it's too small to see.
      opacity: scale < LENS_EDGE ? 0 : opacity * Math.min(1, 0.35 + scale / LENS),
    };
  });
  return <Animated.View style={[{ position: "absolute", backgroundColor: color }, style]} />;
}
/** The most fainter dots drawn for those still to come (see `more`); past that, they'd only run together. */
const MORE_DOTS = 300;
/** The handle's right edge sits this far in from the bar's. */
const HANDLE_INSET = 4;

/**
 * Something marked along the bar (see EdgeScrollBar's `marks`): where, 0 (top) to 1 (bottom), and what it is. A song or a
 * note says what's shown while the handle's beside it: its own date in place of the bar's `label`, and its words under it.
 */
export type ScrollMark =
  | { at: number; kind: 'photo' | 'post' }
  | { at: number; kind: 'song' | 'note'; label: string; date: string };
/**
 * A scroll bar by post, the same wherever the posts are shown (the map, the feed): a dot for each, evenly down it in order,
 * and where it is is which post it's at. `n` posts' dots.
 */
export const postMarks = (n: number): ScrollMark[] =>
  Array.from({ length: n }, (_, k) => ({ at: n > 1 ? k / (n - 1) : 0, kind: 'post' as const }));

/**
 * How far along by post (0 to 1) something is that's scrolled `v` along, where `targets` are how far it's scrolled to be
 * at each post (in order, never going back): between two posts' places, as far between them.
 */
export function alongPosts(targets: number[], v: number) {
  'worklet';
  const n = targets.length;
  if (n < 2 || v <= targets[0]) return 0;
  for (let k = 0; k < n - 1; k++) {
    if (v <= targets[k + 1]) {
      const span = targets[k + 1] - targets[k];
      return (k + (span > 0 ? (v - targets[k]) / span : 0)) / (n - 1);
    }
  }
  return 1;
}

/** And back: how far to scroll to be `at` (0 to 1) along by post, between the places of the posts either side. */
export function scrolledFor(targets: number[], at: number) {
  'worklet';
  const n = targets.length;
  if (n === 0) return 0;
  if (n === 1) return targets[0];
  const f = Math.min(1, Math.max(0, at)) * (n - 1);
  const k = Math.min(n - 2, Math.floor(f));
  return targets[k] + (targets[k + 1] - targets[k]) * (f - k);
}

/** How many lines of a note's words show beside the handle (a song's title and artist get one). */
const NOTE_LINES = 3;


/**
 * A scroll bar down the right of a list, as in Photos: a handle for how far down it is, which can be dragged to move through it, with `label` (the date there) beside it while it's moving. Lay it over the list, as tall as it is.
 * `scrollY`, `contentHeight` and `viewHeight` are the list's; `scrollTo` moves it to an offset.
 */
export function ScrollBar({
  scrollY,
  contentHeight,
  viewHeight,
  scrollTo,
  label,
  top = 0,
  bottom = 0,
  marks,
  more,
}: {
  scrollY: { readonly value: number };
  contentHeight: number;
  viewHeight: number;
  scrollTo: (offset: number) => void;
  /** Dots down the bar (see EdgeScrollBar), each where it's scrolled to (0 to 1) to be at the top. */
  marks?: ScrollMark[];
  /** How many more are still to come (see EdgeScrollBar). */
  more?: number;
  /** Shown beside the handle while it's moving. Left out, there's just the handle. */
  label?: string;
  /** Room kept clear above and below its track. */
  top?: number;
  bottom?: number;
}) {
  const range = contentHeight - viewHeight;
  const along = useDerivedValue(() => (range > 0 ? Math.min(1, Math.max(0, scrollY.value / range)) : 0));
  if (range <= 0) return null;
  return (
    <EdgeScrollBar
      along={along}
      scrubTo={(at) => {
        "worklet";
        runOnJS(scrollTo)(at * range);
      }}
      height={viewHeight}
      label={label}
      top={top}
      bottom={bottom}
      marks={marks}
      more={more}
    />
  );
}

/**
 * The same scroll bar, for something that isn't a list (the photo map): `along` is how far down it is, 0 (top) to 1
 * (bottom), and `scrubTo` (a worklet) moves it there. `height` is how tall what it's laid over is. While `hidden` is true it
 * fades away and doesn't catch touches; `labelShows` (0 to 1) is how much the label may show. `onBegin` and `onFinalize`
 * (worklets) hear a drag on it start and end.
 */
export function EdgeScrollBar({
  along,
  scrubTo,
  height,
  label,
  top: topEdge = 0,
  bottom = 0,
  hidden,
  labelShows,
  onBegin,
  onFinalize,
  marks,
  onSideways,
  more = 0,
  markSpacing,
}: {
  /**
   * The most room between one mark and the next: with few of them, the bar's only as long as that makes it, in the middle of
   * where it could go, rather than spreading them out down all of it.
   */
  markSpacing?: number;
  along: { readonly value: number };
  scrubTo: (at: number) => void;
  height: number;
  label?: string;
  top?: number;
  bottom?: number;
  hidden?: { readonly value: boolean };
  labelShows?: { readonly value: number };
  onBegin?: () => void;
  onFinalize?: () => void;
  /**
   * Small dots beside the track, always there, where the handle's middle would be at each: on the map, every post, the
   * songs and notes (which aren't on it) brighter than the photos. While the handle's beside a song or a note, its words
   * show under the date (with a tick of the phone as it's dragged onto one).
   */
  marks?: ScrollMark[];
  /**
   * A swipe sideways, rather than up or down, that starts on the edge: heard as it goes (how far across) and as it ends (how
   * far, and how fast), instead of moving through. Worklets.
   */
  onSideways?: { update: (dx: number) => void; end: (dx: number, velocityX: number) => void };
  /**
   * How many more there are to mark that aren't there yet (still being read, on opening). The bar is for all of them
   * meanwhile: what's there takes the top of it, as much as its share, and the rest have fainter dots, evenly down the rest.
   */
  more?: number;
}) {
  const { colors, type } = useTheme();
  // How much of the bar what's there takes: all of it, unless there are more to come.
  const reach = more > 0 && marks && marks.length > 0 ? marks.length / (marks.length + more) : 1;
  const moreDots = reach < 1 ? Math.min(more, MORE_DOTS) : 0;
  const fullTrack = height - topEdge - bottom - HANDLE_HEIGHT;
  // Kept short, in the middle of where it could go, so its marks are no further apart than `markSpacing`.
  const track =
    markSpacing !== undefined && marks && marks.length > 1 && moreDots === 0
      ? Math.min(fullTrack, (marks.length - 1) * markSpacing)
      : fullTrack;
  const top = topEdge + (fullTrack - track) / 2;
  const dragging = useSharedValue(false);

  // Seen while it's moving, then fading away a little after it stops, as iOS's does.
  const shown = useSharedValue(0);
  // The label only while the bar itself is being used (dragged, or touched down the edge), not as what it's beside is
  // scrolled: then it'd only cover what's being looked at.
  const labelOn = useSharedValue(0);
  useAnimatedReaction(
    () => along.value,
    (now, before) => {
      if (before === null || now === before) return;
      shown.set(
        withTiming(1, { duration: 100 }, () => {
          if (!dragging.value)
            shown.set(withDelay(LINGER_MS, withTiming(0, { duration: 300 })));
        }),
      );
    },
  );

  // Not catching touches while it's hidden.
  const [isHidden, setHidden] = useState(false);
  useAnimatedReaction(
    () => hidden?.value ?? false,
    (now, before) => {
      if (now !== before) runOnJS(setHidden)(now);
    },
  );

  const [active, setActive] = useState(false);
  // Where it was when the drag started (0 to 1): the handle follows the finger from there.
  const from = useSharedValue(0);
  const pagerGesture = usePagerGesture();
  // The handle, a little around it, and a narrow strip down the edge (see `jump`) catch a touch; taps elsewhere beside the
  // edge (a post's ⋮) still reach what's under it.
  const drag = usePanGesture({
    // Not a swipe between the pages.
    block: pagerGesture ?? undefined,
    hitSlop: { top: 8, bottom: 8, left: 12 },
    onBegin: () => {
      "worklet";
      dragging.set(true);
      from.set(along.value);
      shown.set(withTiming(1, { duration: 100 }));
      labelOn.set(withTiming(1, { duration: 100 }));
      onBegin?.();
      runOnJS(setActive)(true);
    },
    onUpdate: (e) => {
      "worklet";
      scrubTo(Math.min(1, Math.max(0, from.value + e.translationY / (track * reach))));
    },
    onFinalize: () => {
      "worklet";
      dragging.set(false);
      shown.set(withDelay(LINGER_MS, withTiming(0, { duration: 300 })));
      labelOn.set(withDelay(LINGER_MS, withTiming(0, { duration: 300 })));
      onFinalize?.();
      runOnJS(setActive)(false);
    },
  });
  // Anywhere down the edge: it jumps to where the finger is (the handle's middle under it), then follows it.
  const toFinger = (y: number) => {
    "worklet";
    // Below what's there (more still to come), as far down as there is.
    return Math.min(1, Math.max(0, (y - top - HANDLE_HEIGHT / 2) / track / reach));
  };
  // Whether the touch on the edge became a swipe sideways (see `onSideways`).
  const sideways = useSharedValue(false);
  const jump = usePanGesture({
    block: pagerGesture ?? undefined,
    minDistance: JUMP_AFTER,
    onActivate: (e) => {
      "worklet";
      if (onSideways && Math.abs(e.translationX) > Math.abs(e.translationY)) {
        sideways.set(true);
        onSideways.update(e.translationX);
        return;
      }
      sideways.set(false);
      dragging.set(true);
      shown.set(withTiming(1, { duration: 100 }));
      labelOn.set(withTiming(1, { duration: 100 }));
      onBegin?.();
      scrubTo(toFinger(e.y));
      runOnJS(setActive)(true);
    },
    onUpdate: (e) => {
      "worklet";
      if (sideways.value) return onSideways?.update(e.translationX);
      scrubTo(toFinger(e.y));
    },
    onDeactivate: (e) => {
      "worklet";
      if (sideways.value) {
        sideways.set(false);
        onSideways?.end(e.translationX, e.velocityX);
        return;
      }
      dragging.set(false);
      shown.set(withDelay(LINGER_MS, withTiming(0, { duration: 300 })));
      labelOn.set(withDelay(LINGER_MS, withTiming(0, { duration: 300 })));
      onFinalize?.();
      runOnJS(setActive)(false);
    },
  });

  // Moved by its position, not a transform: what can be touched follows it then. Moved by a transform, the handle could be
  // seen moving while the spot that catches a touch stayed where it first was (it couldn't be grabbed on the map, which opens
  // with it at the bottom).
  const at = useAnimatedStyle(() => ({
    top: top + Math.min(1, Math.max(0, along.value)) * reach * track,
  }));
  const visible = useDerivedValue(() => withTiming(hidden?.value ? 0 : 1, { duration: 150 }));
  const whole = useAnimatedStyle(() => ({ opacity: visible.value }));
  const handle = useAnimatedStyle(() => ({
    opacity: 0.35 + 0.65 * shown.value,
  }));
  const labelStyle = useAnimatedStyle(() => ({ opacity: labelOn.value * (labelShows?.value ?? 1) }));

  // Always there, quietly, and clearer while the bar's moving.
  const marksStyle = useAnimatedStyle(() => ({ opacity: 0.55 + 0.45 * shown.value }));

  // The song or note the handle's beside (the nearest, if it's beside several), or -1. Photos are on the map already.
  const [near, setNear] = useState(-1);
  const markAt = useMemo(() => (marks ?? []).map((m) => ('label' in m ? m.at : Infinity)), [marks]);
  const tick = () => void Haptics.selectionAsync();
  useAnimatedReaction(
    () => {
      let nearest = -1;
      let distance = Infinity;
      markAt.forEach((at, i) => {
        const d = Math.abs(at - along.value) * track;
        if (d <= HANDLE_HEIGHT / 2 && d < distance) {
          nearest = i;
          distance = d;
        }
      });
      return nearest;
    },
    (now, before) => {
      if (now === before) return;
      runOnJS(setNear)(now);
      if (now >= 0 && before !== null && dragging.value) runOnJS(tick)();
    },
  );
  // The dot for where it is now: the nearest to it, whatever it marks.
  const [current, setCurrent] = useState(-1);
  const allAt = useMemo(() => (marks ?? []).map((m) => m.at), [marks]);
  useAnimatedReaction(
    () => {
      let nearest = -1;
      let distance = Infinity;
      allAt.forEach((at, i) => {
        const d = Math.abs(at - along.value);
        if (d < distance) {
          nearest = i;
          distance = d;
        }
      });
      return nearest;
    },
    (now, before) => {
      if (now === before) return;
      runOnJS(setCurrent)(now);
      // A tick each time it reaches another dot, while the bar's being used to move (not as what's beside it is scrolled).
      if (before !== null && now >= 0 && dragging.value) runOnJS(tick)();
    },
  );
  const dotted = marks !== undefined && marks.length > 0;
  // Every dot down the track, where its middle is: the marks (photos quiet; songs and notes, which aren't on the map, bright;
  // where it is now no different: only the glass over it says so), then those still to come, fainter, evenly down the rest of the bar.
  const dotY = (at: number) => top + at * track + HANDLE_HEIGHT / 2;
  const dots = dotted
    ? [
        ...marks.map((m, i) => ({
          key: `m${i}`,
          y: dotY(Math.min(1, Math.max(0, m.at)) * reach),
          color: "label" in m ? colors.onBoard : colors.onBoardMuted,
          opacity: 1,
        })),
        ...Array.from({ length: moreDots }, (_, k) => ({
          key: `more${k}`,
          y: dotY(reach + ((1 - reach) * (k + 1)) / moreDots),
          color: colors.onBoardMuted,
          opacity: 0.4,
        })),
      ]
    : [];
  // The pill slides with where it is (not from dot to dot), its middle where the handle's is.
  const lensCentre = useDerivedValue(() => top + Math.min(1, Math.max(0, along.value)) * reach * track + HANDLE_HEIGHT / 2);
  // Only while the bar's being used, coming and going with the date beside it.
  const lensStyle = useAnimatedStyle(() => ({ top: lensCentre.value - DOT_NOW_LONG / 2, opacity: labelOn.value }));
  // Only the dots near it are drawn through it (it's re-chosen as it reaches each dot), with room for it to slide meanwhile.
  const nearY = dotted && current >= 0 && current < marks.length ? dots[current].y : null;
  const inLens = nearY === null ? [] : dots.filter((d) => Math.abs(d.y - nearY) < DOT_NOW_LONG * 1.5);
  const nearMarked = near >= 0 ? marks?.[near] : undefined;
  const nearMark = nearMarked && 'label' in nearMarked ? nearMarked : undefined;

  if (track <= 0) return null;

  return (
    <Animated.View
      pointerEvents={isHidden ? "none" : "box-none"}
      accessibilityElementsHidden
      importantForAccessibility="no-hide-descendants"
      style={[whole, { position: "absolute", top: 0, bottom: 0, right: 0, width: GRAB }]}
    >
      {/* Down the edge, under the handle: a touch there that moves a little jumps to it. */}
      <GestureDetector gesture={jump}>
        <View style={{ position: "absolute", right: 0, top: 0, bottom: 0, width: TRACK_GRAB }} />
      </GestureDetector>
      {/* Down the track, where the handle's middle would be at each; with them, they're the handle. */}
      {dotted ? (
        <Animated.View pointerEvents="none" style={[StyleSheet.absoluteFill, marksStyle]}>
          {dots.map((d) => (
            <View
              key={d.key}
              style={{
                position: "absolute",
                // Centred where the handle's bar would be.
                right: HANDLE_INSET + HANDLE_WIDTH / 2 - DOT / 2,
                top: d.y - DOT / 2,
                width: DOT,
                height: DOT,
                borderRadius: DOT / 2,
                backgroundColor: d.color,
                opacity: d.opacity,
              }}
            />
          ))}
          {/* Where it is now: a glass pill over the dots, a lens, with the dots under it drawn bigger inside it. */}
          {/* Where it is now: a glass pill sliding over the dots, a curved lens, the dots under it drawn through it. */}
          <Animated.View
            style={[
              {
                position: "absolute",
                right: HANDLE_INSET + HANDLE_WIDTH / 2 - DOT_NOW / 2,
                width: DOT_NOW,
                height: DOT_NOW_LONG,
              },
              lensStyle,
            ]}
          >
            <Glass style={{ flex: 1, borderRadius: DOT_NOW / 2 }}>
              {inLens.map((d) => (
                <LensDot key={d.key} y={d.y} color={d.color} opacity={d.opacity} centre={lensCentre} />
              ))}
            </Glass>
          </Animated.View>
        </Animated.View>
      ) : null}
      <GestureDetector gesture={drag}>
        <Animated.View
          style={[
            {
              position: "absolute",
              right: 0,
              top: 0,
              width: GRAB,
              height: HANDLE_HEIGHT,
              flexDirection: "row",
              alignItems: "center",
              justifyContent: "flex-end",
            },
            at,
          ]}
        >
          {/* The date there, to the left of the handle. */}
          {label ? (
            <Animated.View
              pointerEvents="none"
              style={[labelStyle, { position: "absolute", right: GRAB - 4 }]}
            >
              {/* Frosted, as it floats over what's scrolling. Beside a mark, its words under the date. */}
              <Glass
                style={{
                  minHeight: 28,
                  maxWidth: LABEL_WIDEST,
                  borderRadius: 14,
                  paddingHorizontal: 12,
                  paddingVertical: nearMark ? 6 : 0,
                  gap: 2,
                  justifyContent: "center",
                }}
              >
                <RNText
                  numberOfLines={1}
                  style={[type.widgetText, { color: colors.onBoard }]}
                >
                  {nearMark?.date ?? label}
                </RNText>
                {nearMark ? (
                  <View style={{ flexDirection: "row", alignItems: "flex-start", gap: 4 }}>
                    <Icon
                      ios={nearMark.kind === "song" ? "music.note" : "text.alignleft"}
                      material={nearMark.kind === "song" ? "music_note" : "notes"}
                      size={10}
                      color={colors.onBoardMuted}
                    />
                    <RNText
                      numberOfLines={nearMark.kind === "note" ? NOTE_LINES : 1}
                      style={[type.widgetCaption, { flexShrink: 1, color: colors.onBoardMuted }]}
                    >
                      {nearMark.label}
                    </RNText>
                  </View>
                ) : null}
              </Glass>
            </Animated.View>
          ) : null}
          {/* With dots, no bar: it's still there to grab, unseen, where it is now. */}
          <Animated.View
            style={[
              handle,
              {
                marginRight: HANDLE_INSET,
                width: active ? HANDLE_WIDTH + 2 : HANDLE_WIDTH,
                height: HANDLE_HEIGHT,
                borderRadius: HANDLE_WIDTH,
                backgroundColor: dotted ? "transparent" : active ? colors.onBoard : colors.onBoardMuted,
              },
            ]}
          />
        </Animated.View>
      </GestureDetector>
    </Animated.View>
  );
}
