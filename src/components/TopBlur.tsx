import { BlurView } from 'expo-blur';
import type { RefObject } from 'react';
import type { ViewInstance, ViewStyle } from 'react-native';

// Web: masked views aren't available, so the blur fades out with a CSS mask instead.
const fade = { maskImage: 'linear-gradient(to bottom, black 45%, transparent)' } as ViewStyle;

/** Blur that's strongest at the top of the screen and fades out downward (see TopBlur.native.tsx). */
export function TopBlur({ height }: { height: number; target?: RefObject<ViewInstance | null> }) {
  return (
    <BlurView
      pointerEvents="none"
      intensity={40}
      tint="dark"
      style={[{ position: 'absolute', left: 0, right: 0, top: 0, height }, fade]}
    />
  );
}
