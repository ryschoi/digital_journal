import type { AndroidSymbol, SFSymbol } from 'expo-symbols';

import { useTheme } from '@/theme/useTheme';

import { GlassButton } from './Glass';
import { Icon } from './Icon';

export type CircleButtonProps = { systemImage: SFSymbol; materialIcon: AndroidSymbol; label: string; onPress: () => void; /** Draw the symbol in a fixed box, so buttons with different symbols come out the same size. */ uniform?: boolean; /** A smaller button, for a secondary control beside the main one. */ small?: boolean };

/** A round frosted button with a symbol. iOS uses the system's glass button, as on a sheet's toolbar (CircleButton.ios.tsx). */
export function CircleButton({ systemImage, materialIcon, label, onPress, small }: CircleButtonProps) {
  const { colors } = useTheme();
  return <GlassButton icon={<Icon ios={systemImage} material={materialIcon} size={small ? 14 : 16} color={colors.onBoard} />} onPress={onPress} accessibilityLabel={label} size={small ? 30 : undefined} />;
}
