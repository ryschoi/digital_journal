import { Image } from 'expo-image';
import { View } from 'react-native';

import type { SongSize } from '@/posts/types';

// Figma draws the 1.5pt outline centered on the frame's edge, so half of it sits outside;
// React Native draws borders inside. So the box is half an outline bigger all round,
// and its padding and corners are measured from the outline's middle as in Figma.
const STROKE = 1.5;
// A little more room inside the outline than in Figma (2pt), so it reads at this small size.
const EXTRA = 0.5;
const grow = (n: number) => n + STROKE + EXTRA * 2;
const inset = (n: number) => n - STROKE / 2 + EXTRA;

// The large icon is drawn a little smaller than in Figma, so it sits closer to the small one's size.
// Only the cover and the lines' length shrink: the outline, the lines' weight and the spacing stay as in Figma.
const LARGE = 0.85;
const large = {
  cover: 15 * LARGE,
  coverRadius: 4 * LARGE,
  lines: 15.25 * LARGE,
  // Between the cover and the lines (Figma: 26 tall = 2 + 15 + this + 3.25 + 2).
  gap: 3.75,
};

const LINES = {
  default: require('../../../assets/icons/cover-small-line.svg'),
  large: require('../../../assets/icons/cover-large-line.svg'),
};

/**
 * A song post's cover size as a tiny song card (Figma 105:605): a small cover
 * beside two lines of words, or a large cover above them.
 */
export function CoverIcon({ size, color }: { size: SongSize; color: string }) {
  const isLarge = size === 'large';
  const linesWidth = isLarge ? large.lines : 13.25;
  return (
    <View
      style={{
        borderWidth: STROKE,
        borderColor: color,
        borderRadius: 5 + STROKE / 2 + EXTRA,
        padding: inset(2),
        ...(isLarge
          ? // Sized by what's inside, so the padding and gap don't shrink with it.
            { flexDirection: 'column', alignItems: 'flex-start', gap: large.gap }
          : { width: grow(28), height: grow(14), flexDirection: 'row', alignItems: 'flex-end', gap: 1 }),
      }}
    >
      <View style={isLarge ? { width: large.cover, height: large.cover, borderRadius: large.coverRadius, backgroundColor: color } : { width: 10, height: 10, borderRadius: 2, backgroundColor: color }} />
      {/* The lines' artwork is a little taller than their slot, and hangs above it. It stretches
          only sideways (the SVG doesn't keep its aspect), so the lines keep their thickness. */}
      <View style={{ width: linesWidth, height: 3.25 }}>
        <Image
          source={isLarge ? LINES.large : LINES.default}
          tintColor={color}
          contentFit="fill"
          style={{ position: 'absolute', top: -1.25, left: 0, width: linesWidth, height: 4.5 }}
        />
      </View>
    </View>
  );
}
