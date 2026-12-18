import { BlurView } from 'expo-blur';
import { GlassView, isGlassEffectAPIAvailable, isLiquidGlassAvailable } from 'expo-glass-effect';
import type { AndroidSymbol, SFSymbol } from 'expo-symbols';
import type { ReactNode } from 'react';
import { Platform, Pressable, Text as RNText, View, type ViewStyle } from 'react-native';

import { BUTTON_SIZE, DISABLED_OPACITY, ICON_SIZE, PRESSED_OPACITY, hitSlopFor, type ButtonSize } from '@/theme/controls';
import { useTheme } from '@/theme/useTheme';

import { Icon } from './Icon';

/** Whether iOS's own Liquid Glass can be drawn (iOS 26 on). Before that, and on Android and web, it's a frosted blur. */
export const liquidGlass = Platform.OS === 'ios' && isLiquidGlassAvailable() && isGlassEffectAPIAvailable();

/** Glass to float controls on: iOS's Liquid Glass where there is it, otherwise frosted material. Always dark, to sit on the board. */
export function Glass({ children, style }: { children?: ReactNode; style?: ViewStyle }) {
  if (liquidGlass) {
    return (
      <GlassView colorScheme="dark" glassEffectStyle="regular" style={[{ overflow: 'hidden' }, style]}>
        {children}
      </GlassView>
    );
  }
  return (
    <BlurView intensity={60} tint="systemThinMaterialDark" style={[{ overflow: 'hidden' }, style]}>
      {children}
    </BlurView>
  );
}

export type GlassButtonProps = {
  /** The symbol: SF Symbols on iOS, Material Symbols elsewhere. Sized by the button (see ICON_SIZE). */
  ios?: SFSymbol;
  material?: AndroidSymbol;
  /** Words beside (or instead of) the symbol, which make it a pill. */
  label?: string;
  /** Something to draw in place of the symbol (an animated one, say). */
  children?: ReactNode;
  onPress: () => void;
  accessibilityLabel?: string;
  /** `regular` for most buttons; `small` for one sitting on something else (a photo, a tile). */
  size?: ButtonSize;
  disabled?: boolean;
};

/**
 * The app's one button: round with just a symbol, or a pill with words. Every button on the board is one of these, so they
 * all match the new post +. It takes touches a little past its edges, so even the small one is easy to hit.
 */
export function GlassButton({ ios, material, label, children, onPress, accessibilityLabel, size = 'regular', disabled }: GlassButtonProps) {
  const { colors, space, type } = useTheme();
  const height = BUTTON_SIZE[size];
  const icon = children ?? (ios && material ? <Icon ios={ios} material={material} size={ICON_SIZE[size]} color={colors.onBoard} /> : null);
  return (
    <Pressable
      onPress={onPress}
      disabled={disabled}
      accessibilityRole="button"
      accessibilityLabel={accessibilityLabel ?? label}
      accessibilityState={{ disabled: !!disabled }}
      hitSlop={hitSlopFor(height)}
      style={({ pressed }) => ({ opacity: disabled ? DISABLED_OPACITY : pressed ? PRESSED_OPACITY : 1 })}
    >
      <Glass style={{ height, minWidth: height, borderRadius: height / 2 }}>
        <View
          style={{
            flex: 1,
            flexDirection: 'row',
            alignItems: 'center',
            justifyContent: 'center',
            gap: space[1],
            // A pill's words sit as far in from its ends as its symbol does from the edge of a round one.
            paddingLeft: label ? (icon ? space[3] : space[4]) : 0,
            paddingRight: label ? space[4] : 0,
          }}
        >
          {icon}
          {label ? <RNText style={[type.glassLabel, { color: colors.onBoard }]}>{label}</RNText> : null}
        </View>
      </Glass>
    </Pressable>
  );
}
