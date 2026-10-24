import MaskedViewClass from '@react-native-masked-view/masked-view';
import { BlurView } from 'expo-blur';
import type { ComponentType, ReactElement, RefObject } from 'react';
import { StyleSheet, type ViewInstance, type ViewProps } from 'react-native';
import Svg, { Defs, LinearGradient, Rect, Stop } from 'react-native-svg';

// masked-view 0.3.2 ships class typings that RN 0.88's types no longer accept as JSX.
const MaskedView = MaskedViewClass as unknown as ComponentType<ViewProps & { maskElement: ReactElement }>;

/**
 * Blur that's strongest at the top of the screen and fades out downward, like
 * behind the iOS status bar, so a title stays readable over whatever scrolls
 * under it. One blur, masked by a gradient so it eases off toward the bottom.
 * On Android, pass the `BlurTargetView` wrapping the content underneath.
 */
export function TopBlur({ height, target }: { height: number; target?: RefObject<ViewInstance | null> }) {
  return (
    <MaskedView
      pointerEvents="none"
      style={{ position: 'absolute', left: 0, right: 0, top: 0, height }}
      maskElement={
        // Only the mask's opacity matters: solid where the blur is full, clear where it's gone.
        <Svg style={StyleSheet.absoluteFill} width="100%" height="100%">
          <Defs>
            <LinearGradient id="top-blur-mask" x1="0" y1="0" x2="0" y2="1">
              <Stop offset="0" stopColor="black" stopOpacity={1} />
              <Stop offset="0.45" stopColor="black" stopOpacity={1} />
              <Stop offset="1" stopColor="black" stopOpacity={0} />
            </LinearGradient>
          </Defs>
          <Rect width="100%" height="100%" fill="url(#top-blur-mask)" />
        </Svg>
      }
    >
      <BlurView intensity={40} tint="dark" blurTarget={target} blurMethod="dimezisBlurViewSdk31Plus" style={StyleSheet.absoluteFill} />
    </MaskedView>
  );
}
