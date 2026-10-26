import MaskedViewClass from '@react-native-masked-view/masked-view';
import { BlurView } from 'expo-blur';
import type { ComponentType, ReactElement, RefObject } from 'react';
import { StyleSheet, type ViewInstance, type ViewProps } from 'react-native';
import Svg, { Defs, LinearGradient, Rect, Stop } from 'react-native-svg';

// masked-view 0.3.2 ships class typings that RN 0.88's types no longer accept as JSX.
const MaskedView = MaskedViewClass as unknown as ComponentType<ViewProps & { maskElement: ReactElement }>;

/**
 * The blur behind an open song note, filling whatever it's in. It fades in
 * from nothing at its top edge so it has no line under the header. On Android,
 * pass the `BlurTargetView` wrapping the covers.
 */
export function NoteBlur({ target }: { target?: RefObject<ViewInstance | null> }) {
  return (
    <MaskedView
      pointerEvents="none"
      style={StyleSheet.absoluteFill}
      maskElement={
        // Only the mask's opacity matters: clear at the top, solid from partway down.
        <Svg style={StyleSheet.absoluteFill} width="100%" height="100%">
          <Defs>
            <LinearGradient id="note-blur-mask" x1="0" y1="0" x2="0" y2="1">
              <Stop offset="0" stopColor="black" stopOpacity={0} />
              <Stop offset="0.35" stopColor="black" stopOpacity={1} />
            </LinearGradient>
          </Defs>
          <Rect width="100%" height="100%" fill="url(#note-blur-mask)" />
        </Svg>
      }
    >
      <BlurView intensity={40} tint="dark" blurTarget={target} blurMethod="dimezisBlurViewSdk31Plus" style={StyleSheet.absoluteFill} />
    </MaskedView>
  );
}
