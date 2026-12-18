import { useState } from 'react';
import { Alert } from 'react-native';

import { useAuth } from '@/auth/AuthProvider';
import { ActionRow, Footnote, Group, GroupGap, MainButton, OnboardingScreen } from '@/components/onboarding';

// Local-only mode: this device has journal entries, but the key that opens them isn't here. Nothing is deleted or
// replaced until the user says so, since a restored backup (or the key coming back) could still make them readable.
export default function KeyMissing() {
  const { retryKey, startFresh } = useAuth();
  const [busy, setBusy] = useState(false);

  async function retry() {
    setBusy(true);
    try {
      await retryKey();
    } finally {
      setBusy(false);
    }
  }

  function confirmFresh() {
    Alert.alert(
      'Delete these entries?',
      "They can't be opened without their key, and this can't be undone. Only do this if you've given up on getting the key back.",
      [
        { text: 'Cancel', style: 'cancel' },
        { text: 'Delete and start fresh', style: 'destructive', onPress: () => void startFresh() },
      ],
    );
  }

  return (
    <OnboardingScreen
      title="Your journal’s key is missing"
      subtitle="The entries are still on this device, but the key that opens them can’t be found. Nothing has been changed or deleted. If you restore a backup from before this happened, the key may come back."
    >
      <MainButton label="Try again" busy={busy} onPress={retry} />
      <GroupGap />
      <Group>
        <ActionRow title="Delete Entries and Start Fresh" tone="danger" onPress={confirmFresh} />
      </Group>
      <Footnote>Don’t start fresh unless you’re sure: it deletes the entries on this device.</Footnote>
    </OnboardingScreen>
  );
}
