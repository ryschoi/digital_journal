import { Stack } from 'expo-router';

import { headerOptions } from '@/theme/headerOptions';
import { useTheme } from '@/theme/useTheme';

export default function AppLayout() {
  const theme = useTheme();
  return (
    <Stack screenOptions={headerOptions(theme)}>
      <Stack.Screen name="index" options={{ title: 'Journal' }} />
      <Stack.Screen name="entry/[id]" options={{ title: '' }} />
      <Stack.Screen name="settings" options={{ title: 'Settings' }} />
    </Stack>
  );
}
