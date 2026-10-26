import { createContext, useContext, type ReactNode } from 'react';
import { View, type StyleProp, type ViewStyle } from 'react-native';
import { GestureDetector, usePanGesture, type NativeGesture } from 'react-native-gesture-handler';
import Animated, { scrollTo, useSharedValue, type AnimatedRef, type SharedValue } from 'react-native-reanimated';

type Pager = {
  /** The pages' own swipe, for things inside them that drag sideways to `block`, so they win it. */
  gesture: NativeGesture;
  ref: AnimatedRef<Animated.ScrollView>;
  /** How far the pages are scrolled. */
  x: SharedValue<number>;
  /** One page's width. */
  width: number;
  pages: number;
};

export const PagerContext = createContext<Pager | null>(null);
export const usePagerGesture = () => useContext(PagerContext)?.gesture ?? null;

/** How fast a swipe has to be to turn the page, however short it is. */
const FLING = 500;

/**
 * Turns the pages with a sideways swipe that starts anywhere on it, wherever
 * the pages' own swipe can't be had (the calendar's header, which floats over
 * them, and the edges of the photo map, which keeps sideways drags for itself). The pages follow the finger, then settle on the nearest, or the
 * next one along if the swipe was quick.
 */
export function PageSwipe({ style, children }: { style?: StyleProp<ViewStyle>; children?: ReactNode }) {
  const pager = useContext(PagerContext);
  const start = useSharedValue(0);
  const ref = pager?.ref;
  const x = pager?.x;
  const width = pager?.width ?? 1;
  const last = ((pager?.pages ?? 1) - 1) * width;
  const swipe = usePanGesture({
    enabled: !!pager,
    activeOffsetX: [-10, 10],
    failOffsetY: [-10, 10],
    onBegin: () => {
      'worklet';
      if (x) start.set(x.value);
    },
    onUpdate: (e) => {
      'worklet';
      if (ref) scrollTo(ref, Math.min(last, Math.max(0, start.value - e.translationX)), 0, false);
    },
    onDeactivate: (e) => {
      'worklet';
      if (!ref || !x) return;
      const from = Math.round(start.value / width);
      const to = e.velocityX < -FLING ? from + 1 : e.velocityX > FLING ? from - 1 : Math.round(x.value / width);
      scrollTo(ref, Math.min(last, Math.max(0, to * width)), 0, true);
    },
  });
  return (
    <GestureDetector gesture={swipe}>
      <View style={style}>{children}</View>
    </GestureDetector>
  );
}
