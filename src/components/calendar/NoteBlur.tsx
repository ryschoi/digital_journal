import { BlurView } from 'expo-blur';
import type { RefObject } from 'react';
import { StyleSheet, type ViewInstance, type ViewStyle } from 'react-native';

// Web: masked views aren't available, so the blur fades in with a CSS mask instead.
const fade = { maskImage: 'linear-gradient(to bottom, transparent, black 35%)' } as ViewStyle;

/** The blur behind an open song note, fading in from its top edge (see NoteBlur.native.tsx). */
export function NoteBlur({ target }: { target?: RefObject<ViewInstance | null> }) {
  return <BlurView pointerEvents="none" intensity={40} tint="dark" blurTarget={target} style={[StyleSheet.absoluteFill, fade]} />;
}
