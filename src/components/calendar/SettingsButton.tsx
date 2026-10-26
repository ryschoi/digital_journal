import { router } from 'expo-router';

import { GlassButton } from '@/components/feed/Glass';
import { Icon } from '@/components/feed/Icon';
import { useTheme } from '@/theme/useTheme';

/** Opens settings as a sheet. On the calendar's header; there's no back, since the feed is in the tab bar. */
export function SettingsButton() {
  const { colors } = useTheme();
  return (
    <GlassButton
      icon={<Icon ios="gearshape" material="settings" size={16} color={colors.onBoard} />}
      onPress={() => router.push('/settings')}
      accessibilityLabel="Settings"
    />
  );
}
