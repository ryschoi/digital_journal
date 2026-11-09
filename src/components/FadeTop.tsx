import type { ReactNode } from 'react';
import { View, type StyleProp, type ViewStyle } from 'react-native';

/** Fades `children` out toward its top edge over its top `fade` points, and its bottom over `fadeBottom` (see FadeTop.native.tsx). Web: a CSS mask. */
export function FadeTop({
  fade,
  fadeBottom = 0,
  style,
  children,
}: {
  fade: number;
  fadeBottom?: number;
  height: number;
  style?: StyleProp<ViewStyle>;
  children: ReactNode;
}) {
  const mask = {
    maskImage: `linear-gradient(to bottom, transparent, black ${fade}px, black calc(100% - ${fadeBottom}px), ${fadeBottom > 0 ? 'transparent' : 'black'})`,
  } as ViewStyle;
  return <View style={[style, mask]}>{children}</View>;
}
