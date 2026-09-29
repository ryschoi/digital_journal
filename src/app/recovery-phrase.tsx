import * as Clipboard from 'expo-clipboard';
import { useState } from 'react';
import { Alert, Platform, View } from 'react-native';

import { useAuth } from '@/auth/AuthProvider';
import { Button, Notice, Screen, Text } from '@/components/ui';
import { useTheme } from '@/theme/useTheme';

function notify(message: string) {
  if (Platform.OS === 'web') window.alert(message);
  else Alert.alert(message);
}

export default function RecoveryPhrase() {
  const { recoveryPhrase, acknowledgeRecoveryPhrase } = useAuth();
  const { colors, space, radius } = useTheme();
  const [saved, setSaved] = useState(false);
  const [copied, setCopied] = useState(false);
  const words = recoveryPhrase?.split(' ') ?? [];

  async function copy() {
    if (!recoveryPhrase) return;
    await Clipboard.setStringAsync(recoveryPhrase);
    setCopied(true);
  }

  async function done() {
    const { needsEmailConfirmation } = await acknowledgeRecoveryPhrase();
    if (needsEmailConfirmation) notify('Check your email to confirm your account, then sign in.');
  }

  return (
    <Screen>
      <View style={{ gap: 8, marginTop: space[5] }}>
        <Text variant="h1">Save your recovery phrase</Text>
        <Text tone="muted">
          {"If you forget your password, these 24 words are the only way to get your entries back. Write them down and keep them somewhere safe. We can't show them again."}
        </Text>
      </View>
      <View
        style={{
          flexDirection: 'row',
          flexWrap: 'wrap',
          rowGap: space[2],
          padding: space[5],
          borderRadius: radius.l,
          backgroundColor: colors.surfaceSunk,
          borderWidth: 1,
          borderColor: colors.line,
        }}
      >
        {words.map((w, i) => (
          <View key={i} style={{ width: 150, flexDirection: 'row', gap: space[2], alignItems: 'baseline' }}>
            <Text variant="small" style={{ width: 20, textAlign: 'right' }}>
              {i + 1}
            </Text>
            <Text variant="reading" style={{ fontSize: 17, lineHeight: 26 }}>
              {w}
            </Text>
          </View>
        ))}
      </View>
      {copied ? <Notice tone="success" title="Copied.">Paste it somewhere private, like a password manager.</Notice> : null}
      <Button label="Copy to clipboard" variant="quiet" onPress={copy} />
      <Button label={saved ? '✓ Saved somewhere safe' : 'I have saved my recovery phrase'} variant="secondary" onPress={() => setSaved(true)} />
      <Button label="Continue to my journal" onPress={done} disabled={!saved} />
    </Screen>
  );
}
