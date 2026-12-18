import * as Clipboard from 'expo-clipboard';
import { useState } from 'react';
import { Alert, Platform, Text as RNText, View } from 'react-native';

import { useAuth } from '@/auth/AuthProvider';
import { ActionRow, Footnote, Group, GroupGap, MainButton, OnboardingScreen } from '@/components/onboarding';
import { useTheme } from '@/theme/useTheme';

function notify(message: string) {
  if (Platform.OS === 'web') window.alert(message);
  else Alert.alert(message);
}

export default function RecoveryPhrase() {
  const { recoveryPhrase, acknowledgeRecoveryPhrase } = useAuth();
  const { colors, space, type } = useTheme();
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
    <OnboardingScreen
      title="Save your recovery phrase"
      subtitle="If you forget your password, these 24 words are the only way to get your entries back. Write them down and keep them somewhere safe. We can't show them again."
    >
      {/* The words in two columns, numbered, in the same rounded fill as the rows below. */}
      <View
        style={{
          flexDirection: 'row',
          flexWrap: 'wrap',
          rowGap: space[2],
          paddingVertical: space[5],
          paddingHorizontal: space[5],
          borderRadius: 26,
          backgroundColor: colors.widgetFill,
        }}
      >
        {words.map((w, i) => (
          <View key={i} style={{ width: '50%', flexDirection: 'row', gap: space[3], alignItems: 'baseline' }}>
            <RNText style={[type.footnote, { color: colors.onBoardMuted, width: 20, textAlign: 'right', fontVariant: ['tabular-nums'] }]}>{i + 1}</RNText>
            <RNText style={[type.sheetBody, { color: colors.onBoard }]}>{w}</RNText>
          </View>
        ))}
      </View>
      <GroupGap />
      <Group>
        <ActionRow title={copied ? 'Copied' : 'Copy to Clipboard'} onPress={copy} />
        <ActionRow title="I’ve saved my recovery phrase" tone="plain" checked={saved} onPress={() => setSaved((s) => !s)} />
      </Group>
      {copied ? <Footnote>Paste it somewhere private, like a password manager.</Footnote> : null}
      <MainButton label="Continue to My Journal" disabled={!saved} onPress={done} />
    </OnboardingScreen>
  );
}
