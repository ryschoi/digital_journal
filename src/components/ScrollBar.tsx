import { useState } from "react";
import { Text as RNText } from "react-native";
import { GestureDetector, usePanGesture } from "react-native-gesture-handler";
import Animated, {
  runOnJS,
  useAnimatedReaction,
  useAnimatedStyle,
  useDerivedValue,
  useSharedValue,
  withDelay,
  withTiming,
} from "react-native-reanimated";

import { usePagerGesture } from "@/components/home/pager";
import { useTheme } from "@/theme/useTheme";

import { Glass } from "./feed/Glass";

/** The handle's size, and how wide the area around it that catches a touch is. */
const HANDLE_WIDTH = 5;
const HANDLE_HEIGHT = 44;
const GRAB = 28;
/** How long the label stays after scrolling stops. */
const LINGER_MS = 1200;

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
}: {
  scrollY: { readonly value: number };
  contentHeight: number;
  viewHeight: number;
  scrollTo: (offset: number) => void;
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
  top = 0,
  bottom = 0,
  hidden,
  labelShows,
  onBegin,
  onFinalize,
}: {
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
}) {
  const { colors, type } = useTheme();
  const track = height - top - bottom - HANDLE_HEIGHT;
  const dragging = useSharedValue(false);

  // Seen while it's moving, then fading away a little after it stops, as iOS's does.
  const shown = useSharedValue(0);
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
  // Only the handle catches a touch, so taps beside the edge (a post's ⋮) still reach what's under it.
  const drag = usePanGesture({
    // Not a swipe between the pages.
    block: pagerGesture ?? undefined,
    hitSlop: { top: 8, bottom: 8, left: 12 },
    onBegin: () => {
      "worklet";
      dragging.set(true);
      from.set(along.value);
      shown.set(withTiming(1, { duration: 100 }));
      onBegin?.();
      runOnJS(setActive)(true);
    },
    onUpdate: (e) => {
      "worklet";
      scrubTo(Math.min(1, Math.max(0, from.value + e.translationY / track)));
    },
    onFinalize: () => {
      "worklet";
      dragging.set(false);
      shown.set(withDelay(LINGER_MS, withTiming(0, { duration: 300 })));
      onFinalize?.();
      runOnJS(setActive)(false);
    },
  });

  // Moved by its position, not a transform: what can be touched follows it then. Moved by a transform, the handle could be
  // seen moving while the spot that catches a touch stayed where it first was (it couldn't be grabbed on the map, which opens
  // with it at the bottom).
  const at = useAnimatedStyle(() => ({
    top: top + Math.min(1, Math.max(0, along.value)) * track,
  }));
  const whole = useAnimatedStyle(() => ({
    opacity: withTiming(hidden?.value ? 0 : 1, { duration: 150 }),
  }));
  const handle = useAnimatedStyle(() => ({
    opacity: 0.35 + 0.65 * shown.value,
  }));
  const labelStyle = useAnimatedStyle(() => ({ opacity: shown.value * (labelShows?.value ?? 1) }));

  if (track <= 0) return null;

  return (
    <Animated.View
      pointerEvents={isHidden ? "none" : "box-none"}
      accessibilityElementsHidden
      importantForAccessibility="no-hide-descendants"
      style={[whole, { position: "absolute", top: 0, bottom: 0, right: 0, width: GRAB }]}
    >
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
              {/* Frosted, as it floats over what's scrolling. */}
              <Glass
                style={{
                  height: 28,
                  borderRadius: 14,
                  paddingHorizontal: 12,
                  justifyContent: "center",
                }}
              >
                <RNText
                  numberOfLines={1}
                  style={[type.widgetText, { color: colors.onBoard }]}
                >
                  {label}
                </RNText>
              </Glass>
            </Animated.View>
          ) : null}
          <Animated.View
            style={[
              handle,
              {
                marginRight: 4,
                width: active ? HANDLE_WIDTH + 2 : HANDLE_WIDTH,
                height: HANDLE_HEIGHT,
                borderRadius: HANDLE_WIDTH,
                backgroundColor: active ? colors.onBoard : colors.onBoardMuted,
              },
            ]}
          />
        </Animated.View>
      </GestureDetector>
    </Animated.View>
  );
}
