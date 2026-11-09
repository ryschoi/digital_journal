import { Image } from 'expo-image';
import { StyleSheet, View, type ViewStyle } from 'react-native';

/** How strongly the backdrop shows, where it's fully in. */
export const BACKDROP_OPACITY = 0.15;

// Web: masked views aren't available, so it fades in with a CSS mask instead.
const fade = { maskImage: 'linear-gradient(to bottom, transparent, black 60%)' } as ViewStyle;

/** A soft, grainy wash of warm light behind the footer, fading in at its top edge (see FooterBackdrop.native.tsx). */
export function FooterBackdrop() {
  return (
    <View pointerEvents="none" style={[StyleSheet.absoluteFill, fade]}>
      <Image source={require('../../../assets/footer-backdrop.png')} contentFit="cover" style={[StyleSheet.absoluteFill, { opacity: BACKDROP_OPACITY }]} />
    </View>
  );
}
