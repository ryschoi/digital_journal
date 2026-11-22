import { Image } from 'expo-image';
import { createContext, useContext, useMemo, useRef, useState, type ReactNode } from 'react';
import { StyleSheet, View, type ViewInstance } from 'react-native';
import Animated, { Easing, useAnimatedStyle, useSharedValue, type SharedValue } from 'react-native-reanimated';

import { useHomeLock } from '@/components/home/Home';

/** How far a photo can be pinched bigger, and how it settles back once it's let go. */
export const ZOOM_MOST = 5;
export const ZOOM_SETTLE = { duration: 240, easing: Easing.out(Easing.cubic) };

type Frame = { x: number; y: number; width: number; height: number };
/** A photo being pinched: its image, where it is (on screen, then in the provider), and which it is (see PhotoCard's `zoomKey`). */
export type Zoomed = { uri: string; frame: Frame; key: string };

/**
 * How a photo being pinched is drawn, over everything: `scale` about the point the fingers started at (`fx`, `fy`, in the
 * photo), moved by how far the fingers have moved since (`tx`, `ty`).
 */
export type ZoomValues = {
  scale: SharedValue<number>;
  tx: SharedValue<number>;
  ty: SharedValue<number>;
  fx: SharedValue<number>;
  fy: SharedValue<number>;
};
type PhotoZoom = ZoomValues & {
  /** Draws the photo over everything, where it is, to grow from there. */
  show: (zoomed: Zoomed) => void;
  /** Takes it away again, once it's settled back. */
  hide: () => void;
  /** The photo whose copy is over everything now, so it's hidden where it is (or it'd show around the copy). */
  covered: string | null;
  active: boolean;
};

const PhotoZoomContext = createContext<PhotoZoom | null>(null);

/** Pinching photos to zoom (see PhotoZoomProvider); null where they can't be. */
export const usePhotoZoom = () => useContext(PhotoZoomContext);

/**
 * How far in a photo's pinched (smaller than it is, which it isn't drawn) to be heard as going back out (see
 * PinchBackContext).
 */
export const PINCH_BACK = 0.8;
/**
 * Hears a photo pinched in, rather than out (a collection's feed, which goes back to the map then): which it is (its
 * `zoomKey`), its card, and the photo. Without it, pinching in does nothing.
 */
export const PinchBackContext = createContext<((key: string, card: ViewInstance | null, photo: { jpeg: string }) => void) | null>(null);

/**
 * Lets photos inside it be pinched to zoom, as in Instagram: the photo grows from where it is, over everything (the posts
 * around it, the header, the +), follows the fingers, and settles back into its place when they let go. Wrap the whole
 * screen in it. While one's pinched, the pages don't swipe.
 */
export function PhotoZoomProvider({ children }: { children: ReactNode }) {
  const scale = useSharedValue(1);
  const tx = useSharedValue(0);
  const ty = useSharedValue(0);
  const fx = useSharedValue(0);
  const fy = useSharedValue(0);
  const [zoomed, setZoomed] = useState<Zoomed | null>(null);
  const [covered, setCovered] = useState<string | null>(null);
  // Where this is on screen, as photos say where they are on screen.
  const root = useRef<ViewInstance>(null);
  useHomeLock(zoomed !== null);

  const value = useMemo<PhotoZoom>(
    () => ({
      scale,
      tx,
      ty,
      fx,
      fy,
      // Where it is in here, from where it is on screen.
      show: (z) =>
        root.current?.measureInWindow((ox, oy) =>
          setZoomed({ ...z, frame: { ...z.frame, x: z.frame.x - ox, y: z.frame.y - oy } }),
        ),
      hide: () => {
        // Both at once, so the photo's back in its place the moment its copy goes.
        setZoomed(null);
        setCovered(null);
      },
      covered,
      active: zoomed !== null,
    }),
    [scale, tx, ty, fx, fy, covered, zoomed],
  );

  return (
    <PhotoZoomContext.Provider value={value}>
      <View ref={root} style={{ flex: 1 }}>
        {children}
        {zoomed ? <ZoomedPhoto zoomed={zoomed} values={value} onShown={() => setCovered(zoomed.key)} /> : null}
      </View>
    </PhotoZoomContext.Provider>
  );
}

/** The copy of the photo being pinched, over everything. */
function ZoomedPhoto({ zoomed, values, onShown }: { zoomed: Zoomed; values: ZoomValues; onShown: () => void }) {
  const { frame } = zoomed;
  const { scale, tx, ty, fx, fy } = values;
  const style = useAnimatedStyle(() => {
    // Grown about where the fingers started, so that point stays under them, and moved with them.
    const ox = fx.value - frame.width / 2;
    const oy = fy.value - frame.height / 2;
    return {
      transform: [
        { translateX: tx.value + ox },
        { translateY: ty.value + oy },
        { scale: scale.value },
        { translateX: -ox },
        { translateY: -oy },
      ],
    };
  });
  return (
    <Animated.View
      pointerEvents="none"
      style={[
        style,
        { position: 'absolute', left: frame.x, top: frame.y, width: frame.width, height: frame.height },
      ]}
    >
      {/* Shown as soon as it's decoded, then the photo under it's hidden. */}
      <Image source={{ uri: zoomed.uri }} contentFit="cover" transition={0} onDisplay={onShown} style={StyleSheet.absoluteFill} />
    </Animated.View>
  );
}
