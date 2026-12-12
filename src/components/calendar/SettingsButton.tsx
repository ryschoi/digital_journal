import { router } from 'expo-router';

import { GlassButton } from '@/components/feed/Glass';

/** The profile button: opens the account page as a sheet. In the Posts page's header; there's no back, since it's a sheet to dismiss. */
export function SettingsButton() {
  return <GlassButton ios="person.crop.circle" material="account_circle" onPress={() => router.push('/settings')} accessibilityLabel="Account" />;
}
