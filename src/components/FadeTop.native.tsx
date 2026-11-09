import MaskedViewClass from '@react-native-masked-view/masked-view';
import type { ComponentType, ReactElement, ReactNode } from 'react';
import { StyleSheet, type StyleProp, type ViewProps, type ViewStyle } from 'react-native';
import Svg, { Defs, LinearGradient, Rect, Stop } from 'react-native-svg';

// masked-view 0.3.2 ships class typings that RN 0.88's types no longer accept as JSX.
const MaskedView = MaskedViewClass as unknown as ComponentType<ViewProps & { maskElement: ReactElement }>;

/**
 * Fades `children` out toward its top edge over its top `fade` points, so what scrolls up under that edge melts away
 * rather than being cut off in a line; and, with `fadeBottom`, toward its bottom edge too. `height` is how tall it is.
 */
export function FadeTop({
  fade,
  fadeBottom = 0,
  height,
  style,
  children,
}: {
  fade: number;
  fadeBottom?: number;
  height: number;
  style?: StyleProp<ViewStyle>;
  children: ReactNode;
}) {
  return (
    <MaskedView
      style={style}
      maskElement={
        // Only the mask's opacity matters: clear at the very top (and bottom), solid between.
        <Svg style={StyleSheet.absoluteFill} width="100%" height="100%">
          <Defs>
            <LinearGradient id="fade-top-mask" x1="0" y1="0" x2="0" y2="1">
              <Stop offset="0" stopColor="black" stopOpacity={0} />
              <Stop offset={Math.min(1, fade / height)} stopColor="black" stopOpacity={1} />
              <Stop offset={Math.max(0, 1 - fadeBottom / height)} stopColor="black" stopOpacity={1} />
              <Stop offset="1" stopColor="black" stopOpacity={fadeBottom > 0 ? 0 : 1} />
            </LinearGradient>
          </Defs>
          <Rect width="100%" height="100%" fill="url(#fade-top-mask)" />
        </Svg>
      }
    >
      {children}
    </MaskedView>
  );
}
