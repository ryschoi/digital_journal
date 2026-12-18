import { useState } from 'react';

import { useAuth } from '@/auth/AuthProvider';
import { FieldRow, Footnote, Group, MainButton, OnboardingScreen, TextLink } from '@/components/onboarding';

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
    <OnboardingScreen title="Unlock your journal" subtitle={email ?? undefined}>
      <Group>
        <FieldRow
          placeholder="Password"
          value={password}
          onChangeText={setPassword}
          secureTextEntry
          autoComplete="current-password"
          textContentType="password"
          onSubmitEditing={submit}
        />
      </Group>
      {error ? <Footnote tone="danger">{error}</Footnote> : null}
      <MainButton label="Unlock" busy={busy} disabled={!password} onPress={submit} />
      <TextLink onPress={signOut}>Sign out</TextLink>
    </OnboardingScreen>
  );
}
