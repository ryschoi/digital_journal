import { BlurView } from 'expo-blur';
import type { ReactNode } from 'react';
import { Pressable, View, type ViewStyle } from 'react-native';

import { Text } from '@/components/ui';
import { useTheme } from '@/theme/useTheme';

/** Frosted material, like the controls floating over the iOS Today View. Always dark, to sit on the board. */
export function Glass({ children, style }: { children?: ReactNode; style?: ViewStyle }) {
  return (
    <BlurView intensity={60} tint="systemThinMaterialDark" style={[{ overflow: 'hidden' }, style]}>
      {children}
    </BlurView>
  );
}

/** A round or pill-shaped frosted button: pass an icon, a label, or both. */
export function GlassButton({
  label,
  icon,
  onPress,
  accessibilityLabel,
  size = 36,
}: {
  label?: string;
  icon?: ReactNode;
  onPress: () => void;
  accessibilityLabel?: string;
  /** How tall it is (and, with just an icon, how wide). */
  size?: number;
}) {
  const { colors, space } = useTheme();
  return (
    <Pressable
      onPress={onPress}
      accessibilityRole="button"
      accessibilityLabel={accessibilityLabel ?? label}
      style={({ pressed }) => ({ opacity: pressed ? 0.6 : 1 })}
    >
      <Glass style={{ height: size, minWidth: size, borderRadius: size / 2 }}>
        <View
          style={{ flex: 1, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: space[1], paddingHorizontal: label ? space[4] : 0 }}
        >
          {icon}
          {label ? (
            <Text variant="label" style={{ color: colors.onBoard }}>
              {label}
            </Text>
          ) : null}
        </View>
      </Glass>
    </Pressable>
  );
}
