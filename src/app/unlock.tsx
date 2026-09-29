import { useState } from 'react';
import { View } from 'react-native';

import { useAuth } from '@/auth/AuthProvider';
import { Button, Notice, Screen, Text, TextField } from '@/components/ui';

// Shown when there's an account session but the encryption key isn't on this
// device, e.g. after closing a browser tab. Works offline.
export default function Unlock() {
  const { email, unlock, signOut } = useAuth();
  const [password, setPassword] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  async function submit() {
    setError(null);
    setBusy(true);
    try {
      await unlock(password);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Could not unlock.');
    } finally {
      setBusy(false);
    }
  }

  return (
    <Screen>
      <View style={{ gap: 8, marginTop: 48, marginBottom: 8 }}>
        <Text variant="h1">Unlock your journal</Text>
        <Text tone="muted">{email}</Text>
      </View>
      <TextField label="Password" value={password} onChangeText={setPassword} secureTextEntry autoComplete="current-password" onSubmitEditing={submit} />
      {error ? <Notice tone="danger">{error}</Notice> : null}
      <Button label="Unlock" onPress={submit} loading={busy} disabled={!password} />
      <Button label="Sign out" variant="quiet" onPress={signOut} />
    </Screen>
  );
}
