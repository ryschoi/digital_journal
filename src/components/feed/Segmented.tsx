import type { ReactNode } from 'react';
import { Pressable, Text as RNText, View, type ViewStyle } from 'react-native';

import { BUTTON_SIZE, PRESSED_OPACITY } from '@/theme/controls';
import { useTheme } from '@/theme/useTheme';

import { Glass } from './Glass';

const PAD = 2;

/**
 * The app's one segmented control (Android and web; iOS uses the system's): a pill as tall as a button, with the chosen
 * segment shaded. `glass` when it floats on the board by itself; leave it off when it's already on glass (a popover card).
 */
export function Segmented<T extends string | number>({
  options,
  value,
  onChange,
  glass,
  stretch,
}: {
  options: { value: T; label: string }[];
  value: T;
  onChange: (value: T) => void;
  glass?: boolean;
  /** Fill the width it's given, each segment the same width. */
  stretch?: boolean;
}) {
  const { colors, space, type } = useTheme();
  const height = BUTTON_SIZE.regular;
  const track: ViewStyle = {
    alignSelf: stretch ? 'stretch' : 'center',
    height,
    borderRadius: height / 2,
    flexDirection: 'row',
    padding: PAD,
    gap: PAD,
  };
  const segments: ReactNode = options.map((o) => {
    const selected = o.value === value;
    return (
      <Pressable
        key={String(o.value)}
        onPress={() => onChange(o.value)}
        accessibilityRole="tab"
        accessibilityState={{ selected }}
        style={({ pressed }) => ({
          flex: stretch ? 1 : undefined,
          height: height - PAD * 2,
          borderRadius: (height - PAD * 2) / 2,
          paddingHorizontal: space[4],
          alignItems: 'center',
          justifyContent: 'center',
          backgroundColor: selected ? colors.widgetFill : undefined,
          opacity: pressed ? PRESSED_OPACITY : 1,
        })}
      >
        <RNText style={[type.glassLabel, { color: selected ? colors.onBoard : colors.onBoardMuted }]}>{o.label}</RNText>
      </Pressable>
    );
  });
  if (glass) return <Glass style={track}>{segments}</Glass>;
  return <View style={[track, { backgroundColor: colors.widgetFill }]}>{segments}</View>;
}
