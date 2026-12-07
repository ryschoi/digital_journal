import { useState } from 'react';
import { Alert, View } from 'react-native';

import { useAuth } from '@/auth/AuthProvider';
import { Button, Notice, Screen, Text } from '@/components/ui';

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
    <Screen>
      <View style={{ gap: 8, marginTop: 48, marginBottom: 8 }}>
        <Text variant="h1">Your journal’s key is missing</Text>
        <Text tone="muted">
          The entries are still on this device, but the key that opens them can’t be found. Nothing has been changed or deleted.
          If you restore a backup from before this happened, the key may come back.
        </Text>
      </View>
      <Notice tone="danger">Don’t start fresh unless you’re sure: it deletes the entries on this device.</Notice>
      <Button label="Try again" onPress={retry} loading={busy} />
      <Button label="Delete entries and start fresh" variant="quiet" onPress={confirmFresh} />
    </Screen>
  );
}
