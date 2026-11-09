import { BlurView } from 'expo-blur';
import type { RefObject } from 'react';
import { View, type ViewInstance, type ViewStyle } from 'react-native';

import { useTheme } from '@/theme/useTheme';

export { READABLE } from './topBlurReadable';

// Web: masked views aren't available, so the blur fades out with a CSS mask instead.
const fade = (edge: 'top' | 'bottom', solid: number) =>
  ({ maskImage: `linear-gradient(to ${edge === 'top' ? 'bottom' : 'top'}, black ${solid * 100}%, transparent)` }) as ViewStyle;

/** Blur that's strongest at the top of the screen and fades out downward, or along the bottom, upward (see TopBlur.native.tsx). */
export function TopBlur({
  height,
  edge = 'top',
  solid = 0.45,
  intensity = 40,
  tint = 0,
}: {
  height: number;
  target?: RefObject<ViewInstance | null>;
  edge?: 'top' | 'bottom';
  solid?: number;
  /** How strong the blur is (expo-blur's 0–100). */
  intensity?: number;
  /** How much of the board's dimming goes over it (0–1); none unless said. */
  tint?: number;
}) {
  const { colors } = useTheme();
  const place = { position: 'absolute', left: 0, right: 0, height, [edge]: 0 } as const;
  return (
    <>
      <BlurView pointerEvents="none" intensity={intensity} tint="dark" style={[place, fade(edge, solid)]} />
      {tint > 0 ? (
        <View
          pointerEvents="none"
          style={[
            place,
            {
              opacity: tint,
              backgroundImage: `linear-gradient(to ${edge === 'top' ? 'bottom' : 'top'}, ${colors.boardScrim} ${Math.round(solid * 100)}%, transparent)`,
            },
          ]}
        />
      ) : null}
    </>
  );
}
