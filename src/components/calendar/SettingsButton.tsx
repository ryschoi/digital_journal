import { router } from 'expo-router';

import { GlassButton } from '@/components/feed/Glass';
import { Icon } from '@/components/feed/Icon';
import { useTheme } from '@/theme/useTheme';

/** The profile button: opens the account page as a sheet. In the Posts page's header; there's no back, since it's a sheet to dismiss. */
export function SettingsButton() {
  const { colors } = useTheme();
  return (
    <GlassButton
      icon={<Icon ios="person.crop.circle" material="account_circle" size={16} color={colors.onBoard} />}
      onPress={() => router.push('/settings')}
      accessibilityLabel="Account"
    />
  );
}
