import { router } from 'expo-router';
import { Text as RNText } from 'react-native';

import { useAuth } from '@/auth/AuthProvider';
import { GlassButton } from '@/components/feed/Glass';
import { useTheme } from '@/theme/useTheme';

/**
 * The profile button: opens the account page as a sheet. In the Posts page's header; there's no back, since it's a sheet to
 * dismiss. It shows the same initial as the account page's avatar (the email's first letter), or a person when there's no email.
 */
export function SettingsButton() {
  const { email } = useAuth();
  const { colors, type } = useTheme();
  const initial = email?.trim().charAt(0).toUpperCase();
  const open = () => router.push('/settings');
  if (!initial) {
    return <GlassButton ios="person.crop.circle" material="account_circle" onPress={open} accessibilityLabel="Account" />;
  }
  return (
    <GlassButton onPress={open} accessibilityLabel="Account">
      <RNText style={[type.glassLabel, { color: colors.onBoard, includeFontPadding: false }]}>{initial}</RNText>
    </GlassButton>
  );
}
