import { Pressable } from 'react-native';

import { Text } from '@/components/ui';
import type { SongSize } from '@/posts/types';
import { useTheme } from '@/theme/useTheme';

import { SIZES } from './coverSizes';
import { Glass } from './Glass';

/** A frosted pill for a song's cover size, like the board's other glass controls. iOS uses the system's segmented control (SizeSwitch.ios.tsx). */
export function SizeSwitch({ value, onChange }: { value: SongSize; onChange: (size: SongSize) => void }) {
  const { colors, space, type } = useTheme();
  return (
    <Glass style={{ alignSelf: 'center', height: 36, borderRadius: 18, flexDirection: 'row', padding: 2, gap: 2 }}>
      {SIZES.map((s) => {
        const selected = s.size === value;
        return (
          <Pressable
            key={s.size}
            onPress={() => onChange(s.size)}
            accessibilityRole="tab"
            accessibilityState={{ selected }}
            style={({ pressed }) => ({
              height: 32,
              borderRadius: 16,
              paddingHorizontal: space[4],
              justifyContent: 'center',
              backgroundColor: selected ? colors.widgetFill : undefined,
              opacity: pressed ? 0.6 : 1,
            })}
          >
            <Text style={[type.label, { color: selected ? colors.onBoard : colors.onBoardMuted }]}>{s.label}</Text>
          </Pressable>
        );
      })}
    </Glass>
  );
}
