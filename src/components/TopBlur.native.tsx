import MaskedViewClass from '@react-native-masked-view/masked-view';
import { BlurView } from 'expo-blur';
import type { ComponentType, ReactElement, RefObject } from 'react';
import { StyleSheet, View, type ViewInstance, type ViewProps } from 'react-native';
import Svg, { Defs, LinearGradient, Rect, Stop } from 'react-native-svg';

import { useTheme } from '@/theme/useTheme';

export { READABLE } from './topBlurReadable';

// masked-view 0.3.2 ships class typings that RN 0.88's types no longer accept as JSX.
const MaskedView = MaskedViewClass as unknown as ComponentType<ViewProps & { maskElement: ReactElement }>;

/**
 * Blur that's strongest at the top of the screen and fades out downward, like
 * behind the iOS status bar, so a title stays readable over whatever scrolls
 * under it. One blur, masked by a gradient so it eases off toward the bottom.
 * On Android, pass the `BlurTargetView` wrapping the content underneath. With `edge="bottom"`, the same along the bottom,
 * fading out upward. `tint` darkens it too, fading the same way, so light words stay readable over light pictures.
 */
export function TopBlur({
  height,
  target,
  edge = 'top',
  solid = 0.45,
  intensity = 40,
  tint = 0,
}: {
  height: number;
  target?: RefObject<ViewInstance | null>;
  edge?: 'top' | 'bottom';
  /** How much of it, from the edge, is blurred all the way before it starts fading. */
  solid?: number;
  /** How strong the blur is (expo-blur's 0–100). */
  intensity?: number;
  /** How much of the board's dimming goes over it (0–1); none unless said. */
  tint?: number;
}) {
  const { colors } = useTheme();
  const bottom = edge === 'bottom';
  return (
    <>
    <MaskedView
      pointerEvents="none"
      style={{ position: 'absolute', left: 0, right: 0, height, [edge]: 0 }}
      maskElement={
        // Only the mask's opacity matters: solid where the blur is full, clear where it's gone.
        <Svg style={StyleSheet.absoluteFill} width="100%" height="100%">
          <Defs>
            <LinearGradient id={`${edge}-blur-mask`} x1="0" y1={bottom ? '1' : '0'} x2="0" y2={bottom ? '0' : '1'}>
              <Stop offset="0" stopColor="black" stopOpacity={1} />
              <Stop offset={solid} stopColor="black" stopOpacity={1} />
              <Stop offset="1" stopColor="black" stopOpacity={0} />
            </LinearGradient>
          </Defs>
          <Rect width="100%" height="100%" fill={`url(#${edge}-blur-mask)`} />
        </Svg>
      }
    >
      <BlurView intensity={intensity} tint="dark" blurTarget={target} blurMethod="dimezisBlurViewSdk31Plus" style={StyleSheet.absoluteFill} />
    </MaskedView>
    {tint > 0 ? (
      <View
        pointerEvents="none"
        style={{
          position: 'absolute',
          left: 0,
          right: 0,
          height,
          [edge]: 0,
          opacity: tint,
          backgroundImage: `linear-gradient(to ${bottom ? 'top' : 'bottom'}, ${colors.boardScrim} ${Math.round(solid * 100)}%, transparent)`,
        }}
      />
    ) : null}
    </>
  );
}
