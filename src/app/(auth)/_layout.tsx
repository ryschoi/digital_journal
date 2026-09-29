import { Stack } from 'expo-router';

import { headerOptions } from '@/theme/headerOptions';
import { useTheme } from '@/theme/useTheme';

export default function AuthLayout() {
  const theme = useTheme();
  return (
    <Stack screenOptions={headerOptions(theme)}>
      <Stack.Screen name="sign-in" options={{ title: '' }} />
      <Stack.Screen name="sign-up" options={{ title: '' }} />
    </Stack>
  );
}
