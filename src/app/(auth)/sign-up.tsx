import { Link } from 'expo-router';
import { useState } from 'react';
import { View } from 'react-native';

import { useAuth } from '@/auth/AuthProvider';
import { Button, Notice, Screen, Text, TextField } from '@/components/ui';

const MIN_PASSWORD = 10;

export default function SignUp() {
  const { signUp } = useAuth();
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [confirm, setConfirm] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  async function submit() {
    setError(null);
    if (password.length < MIN_PASSWORD) return setError(`Use at least ${MIN_PASSWORD} characters.`);
    if (password !== confirm) return setError("Passwords don't match.");
    setBusy(true);
    try {
      await signUp(email, password);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Sign up failed.');
    } finally {
      setBusy(false);
    }
  }

  return (
    <Screen>
      <View style={{ gap: 8, marginBottom: 8 }}>
        <Text variant="h1">Start your journal</Text>
        <Text tone="muted">
          {"Entries are encrypted on your device with a key made from your password. No one else can read them, including us, so we can't reset your password for you."}
        </Text>
      </View>
      <TextField label="Email" value={email} onChangeText={setEmail} autoCapitalize="none" autoComplete="email" keyboardType="email-address" />
      <TextField
        label="Password"
        hint={`At least ${MIN_PASSWORD} characters.`}
        value={password}
        onChangeText={setPassword}
        secureTextEntry
        autoComplete="new-password"
      />
      <TextField label="Confirm password" value={confirm} onChangeText={setConfirm} secureTextEntry autoComplete="new-password" onSubmitEditing={submit} />
      {error ? <Notice tone="danger">{error}</Notice> : null}
      {/* The one accent action on this screen. */}
      <Button variant="accent" label={busy ? 'Generating your keys…' : 'Create account'} onPress={submit} loading={busy} disabled={!email || !password} />
      {/* Swaps screens rather than stacking them, so there's nothing to go back to. */}
      <Link href="/sign-in" replace>
        <Text tone="accent">Already have an account? Sign in</Text>
      </Link>
    </Screen>
  );
}
