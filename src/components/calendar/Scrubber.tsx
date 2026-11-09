import { useState } from 'react';
import { View } from 'react-native';
import { GestureDetector, usePanGesture } from 'react-native-gesture-handler';
import Animated, { runOnJS, useAnimatedReaction, useAnimatedStyle, useSharedValue, withDelay, withSequence, withTiming } from 'react-native-reanimated';

import { usePagerGesture } from '@/components/home/pager';
import { useTheme } from '@/theme/useTheme';

/** The scroll bar: the room its line takes, and the date above it; how thick its line is; and its handle's size. */
const SCRUB_BAR = 36;
const SCRUB_LABEL = 20;
export const SCRUB_ROOM = SCRUB_BAR + SCRUB_LABEL;
const SCRUB_LINE = 2;
const SCRUB_HANDLE = 16;
const SCRUB_HANDLE_WIDTH = 6;

/** How far above the scroll bar's date the shade under it fades in from clear. */
const SHADE_FADE = 16;

/**
 * Keeps the bottom of the screen, around the scroll bar, clear of what's scrolling: the board's own colour from the top of
 * the bar's date (where the bar starts, `bottom` up from the bottom of the screen, plus its room) down to the bottom of the
 * screen, easing in from clear just above it so there's no hard line. Drawn under the bar, over everything else.
 */
export function ScrubberShade({ bottom }: { bottom: number }) {
  const { colors } = useTheme();
  const solid = bottom + SCRUB_ROOM;
  const height = solid + SHADE_FADE;
  return (
    <View
      pointerEvents="none"
      style={{
        position: 'absolute',
        left: 0,
        right: 0,
        bottom: 0,
        height,
        backgroundImage: `linear-gradient(to top, ${colors.board} ${Math.round((solid / height) * 100)}%, transparent)`,
      }}
    />
  );
}

/** "Oct 14", with the year if it isn't this one. */
export const dateOf = (at: number) =>
  new Date(at).toLocaleDateString(undefined, {
    month: 'short',
    day: 'numeric',
    year: new Date(at).getFullYear() === new Date().getFullYear() ? undefined : 'numeric',
  });

/**
 * A thin line with a handle for how far along something is, oldest (left) to
 * newest (right), and above it a label (a date) while it's moving, fading 2
 * seconds after it stops. Drag along it, or tap it, to move there.
 */
export function Scrubber({
  along,
  scrubTo,
  label,
  width,
  hidden,
  labelShows,
  onBegin,
  onFinalize,
}: {
  /** How far along it is, 0 to 1. */
  along: { readonly value: number };
  /** Moves to a point along it, 0 to 1. A worklet. */
  scrubTo: (at: number) => void;
  label: string;
  width: number;
  /** While true, it steps aside and doesn't catch touches. */
  hidden?: { readonly value: boolean };
  /** How much the label may show, 0 to 1. */
  labelShows?: { readonly value: number };
  /** As a drag on it starts, and once it's let go. Worklets. */
  onBegin?: () => void;
  onFinalize?: () => void;
}) {
  const { colors, type } = useTheme();
  const pagerGesture = usePagerGesture();
  const scrubAt = (x: number) => {
    'worklet';
    scrubTo(Math.min(1, Math.max(0, x / width)));
  };
  const scrub = usePanGesture({
    block: pagerGesture ?? undefined,
    hitSlop: { top: 8, bottom: 8, left: 12, right: 12 },
    // Straight to where it's touched, then follows the finger.
    onBegin: (e) => {
      'worklet';
      onBegin?.();
      scrubAt(e.x);
    },
    onUpdate: (e) => {
      'worklet';
      scrubAt(e.x);
    },
    onFinalize: () => {
      'worklet';
      onFinalize?.();
    },
  });

  // Not catching touches while it's stepped aside.
  const [isHidden, setHidden] = useState(false);
  useAnimatedReaction(
    () => hidden?.value ?? false,
    (now, before) => {
      if (now !== before) runOnJS(setHidden)(now);
    },
  );
  const barStyle = useAnimatedStyle(() => ({ opacity: withTiming(hidden?.value ? 0 : 1, { duration: 150 }) }));
  const handleStyle = useAnimatedStyle(() => ({ transform: [{ translateX: along.value * width - SCRUB_HANDLE_WIDTH / 2 }] }));

  // The label shows while the handle moves, and fades 2 seconds after it stops.
  const labelShown = useSharedValue(0);
  useAnimatedReaction(
    () => along.value,
    (now, before) => {
      if (before === null || now === before) return;
      labelShown.set(withSequence(withTiming(1, { duration: 120 }), withDelay(2000, withTiming(0, { duration: 300 }))));
    },
  );
  // Centred over the handle, but kept within the line's ends.
  const labelWidth = useSharedValue(0);
  const labelStyle = useAnimatedStyle(() => ({
    opacity: labelShown.value * (labelShows?.value ?? 1),
    transform: [{ translateX: Math.min(width - labelWidth.value, Math.max(0, along.value * width - labelWidth.value / 2)) }],
  }));

  return (
    <GestureDetector gesture={scrub}>
      {/* Taller than it looks, so it's easy to catch. */}
      <Animated.View pointerEvents={isHidden ? 'none' : 'auto'} style={[barStyle, { width, height: SCRUB_ROOM }]}>
        <Animated.Text
          numberOfLines={1}
          onLayout={(e) => labelWidth.set(e.nativeEvent.layout.width)}
          style={[labelStyle, type.fanLabel, { position: 'absolute', left: 0, top: 0, color: colors.onBoardMuted }]}
        >
          {label}
        </Animated.Text>
        <View style={{ marginTop: SCRUB_LABEL, height: SCRUB_BAR, justifyContent: 'center' }}>
          {/* Dimmer than the handle, so it stands out on it. */}
          <View style={{ height: SCRUB_LINE, borderRadius: SCRUB_LINE / 2, backgroundColor: colors.onBoardMuted, opacity: 0.6 }} />
          <Animated.View
            style={[
              handleStyle,
              {
                position: 'absolute',
                left: 0,
                top: (SCRUB_BAR - SCRUB_HANDLE) / 2,
                width: SCRUB_HANDLE_WIDTH,
                height: SCRUB_HANDLE,
                borderRadius: SCRUB_HANDLE_WIDTH / 2,
                backgroundColor: colors.onBoardMuted,
              },
            ]}
          />
        </View>
      </Animated.View>
    </GestureDetector>
  );
}
