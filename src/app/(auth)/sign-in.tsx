import { useState } from 'react';

import { useAuth } from '@/auth/AuthProvider';
import { FieldRow, Footnote, Group, MainButton, OnboardingScreen, TextLink } from '@/components/onboarding';

const MIN_PASSWORD = 10;

type Mode = 'signIn' | 'signUp';

/** Signing in and creating an account, on one screen: someone new also confirms their password and reads what it guards. */
export default function SignIn() {
  const { signIn, signUp } = useAuth();
  const [mode, setMode] = useState<Mode>('signIn');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [confirm, setConfirm] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const isNew = mode === 'signUp';

  function switchTo(next: Mode) {
    setMode(next);
    setError(null);
    setConfirm('');
  }

  async function submit() {
    setError(null);
    if (isNew) {
      if (password.length < MIN_PASSWORD) return setError(`Use at least ${MIN_PASSWORD} characters.`);
      if (password !== confirm) return setError("Passwords don't match.");
    }
    setBusy(true);
    try {
      await (isNew ? signUp(email, password) : signIn(email, password));
    } catch (e) {
      setError(e instanceof Error ? e.message : isNew ? 'Sign up failed.' : 'Sign in failed.');
    } finally {
      setBusy(false);
    }
  }

  return (
    <OnboardingScreen>
      <Group>
        <FieldRow placeholder="Email" value={email} onChangeText={setEmail} autoCapitalize="none" autoComplete="email" keyboardType="email-address" textContentType="emailAddress" />
        <FieldRow
          placeholder="Password"
          value={password}
          onChangeText={setPassword}
          secureTextEntry
          autoComplete={isNew ? 'new-password' : 'current-password'}
          textContentType={isNew ? 'newPassword' : 'password'}
          onSubmitEditing={isNew ? undefined : submit}
        />
        {isNew ? (
          <FieldRow
            placeholder="Confirm password"
            value={confirm}
            onChangeText={setConfirm}
            secureTextEntry
            autoComplete="new-password"
            textContentType="newPassword"
            onSubmitEditing={submit}
          />
        ) : null}
      </Group>
      {error ? <Footnote tone="danger">{error}</Footnote> : isNew ? <Footnote>{`At least ${MIN_PASSWORD} characters.`}</Footnote> : null}
      <TextLink small onPress={() => switchTo(isNew ? 'signIn' : 'signUp')}>
        {isNew ? 'Already have an account? Sign in' : 'Create account'}
      </TextLink>
      <MainButton
        label={isNew ? 'Create account' : 'Sign in'}
        busyLabel={isNew ? 'Generating your keys…' : 'Unlocking your journal…'}
        busy={busy}
        disabled={!email || !password || (isNew && !confirm)}
        onPress={submit}
      />
    </OnboardingScreen>
  );
}
