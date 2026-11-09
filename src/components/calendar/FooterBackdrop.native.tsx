import MaskedViewClass from '@react-native-masked-view/masked-view';
import { Image } from 'expo-image';
import type { ComponentType, ReactElement } from 'react';
import { StyleSheet, type ViewProps } from 'react-native';
import Svg, { Defs, LinearGradient, Rect, Stop } from 'react-native-svg';

// masked-view 0.3.2 ships class typings that RN 0.88's types no longer accept as JSX.
const MaskedView = MaskedViewClass as unknown as ComponentType<ViewProps & { maskElement: ReactElement }>;

/** How strongly the backdrop shows, where it's fully in. */
export const BACKDROP_OPACITY = 0.15;

/**
 * A soft, grainy wash of warm light behind the footer, faint, and fading in
 * from nothing at its top edge so it has no line where it starts. It fills
 * whatever it's in, so place it absolutely.
 */
export function FooterBackdrop() {
  return (
    <MaskedView
      pointerEvents="none"
      style={StyleSheet.absoluteFill}
      maskElement={
        // Only the mask's opacity matters: clear at the top, solid from partway down.
        <Svg style={StyleSheet.absoluteFill} width="100%" height="100%">
          <Defs>
            <LinearGradient id="footer-backdrop-mask" x1="0" y1="0" x2="0" y2="1">
              <Stop offset="0" stopColor="black" stopOpacity={0} />
              <Stop offset="0.6" stopColor="black" stopOpacity={1} />
            </LinearGradient>
          </Defs>
          <Rect width="100%" height="100%" fill="url(#footer-backdrop-mask)" />
        </Svg>
      }
    >
      <Image source={require('../../../assets/footer-backdrop.png')} contentFit="cover" style={[StyleSheet.absoluteFill, { opacity: BACKDROP_OPACITY }]} />
    </MaskedView>
  );
}
