import { Stack } from 'expo-router';

import { headerOptions } from '@/theme/headerOptions';
import { useTheme } from '@/theme/useTheme';

export default function AppLayout() {
  const theme = useTheme();
  return (
    <Stack screenOptions={headerOptions(theme)}>
      {/* Day screens and the calendar draw their own Today View-style header. */}
      <Stack.Screen name="index" options={{ headerShown: false }} />
      <Stack.Screen name="day/[date]" options={{ headerShown: false }} />
      <Stack.Screen name="days" options={{ headerShown: false }} />
      <Stack.Screen name="settings" options={{ title: 'Settings' }} />
    </Stack>
  );
}
