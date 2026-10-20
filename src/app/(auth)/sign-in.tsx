import { Link } from 'expo-router';
import { useState } from 'react';
import { View } from 'react-native';

import { useAuth } from '@/auth/AuthProvider';
import { Button, Notice, Screen, Text, TextField } from '@/components/ui';

export default function SignIn() {
  const { signIn } = useAuth();
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  async function submit() {
    setError(null);
    setBusy(true);
    try {
      await signIn(email, password);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Sign in failed.');
    } finally {
      setBusy(false);
    }
  }

  return (
    <Screen>
      <View style={{ gap: 8, marginBottom: 8 }}>
        <Text variant="h1">Welcome back</Text>
        <Text tone="muted">Sign in to open your journal.</Text>
      </View>
      <TextField label="Email" value={email} onChangeText={setEmail} autoCapitalize="none" autoComplete="email" keyboardType="email-address" />
      <TextField label="Password" value={password} onChangeText={setPassword} secureTextEntry autoComplete="current-password" onSubmitEditing={submit} />
      {error ? <Notice tone="danger" title="Couldn't sign in.">{error}</Notice> : null}
      <Button label={busy ? 'Unlocking your journal…' : 'Sign in'} onPress={submit} loading={busy} disabled={!email || !password} />
      {/* Swaps screens rather than stacking them, so there's nothing to go back to. */}
      <Link href="/sign-up" replace>
        <Text tone="accent">New here? Create an account</Text>
      </Link>
    </Screen>
  );
}
