import { Alert, Platform, View } from 'react-native';

import { useAuth } from '@/auth/AuthProvider';
import { Button, Card, Notice, Screen, Tag, Text } from '@/components/ui';
import { LOCAL_ONLY } from '@/lib/localMode';
import { syncEngine } from '@/sync/syncEngine';
import { describeSyncStatus, syncTone, useSyncStatus } from '@/sync/useSyncStatus';

function confirm(message: string, onConfirm: () => void) {
  if (Platform.OS === 'web') {
    if (window.confirm(message)) onConfirm();
    return;
  }
  Alert.alert(message, undefined, [
    { text: 'Cancel', style: 'cancel' },
    { text: 'Sign out', style: 'destructive', onPress: onConfirm },
  ]);
}

export default function Settings() {
  const { email, signOut } = useAuth();
  const sync = useSyncStatus();

  function handleSignOut() {
    // Signing out wipes this device's local copy, so warn if anything hasn't reached the server.
    if (sync.pending > 0) {
      confirm(`${sync.pending} change(s) haven't synced yet and will be lost. Sign out anyway?`, signOut);
    } else {
      void signOut();
    }
  }

  if (LOCAL_ONLY) {
    return (
      <Screen>
        <Notice tone="warning" title="Local-only mode">
          There is no account. Entries are saved only on this device and do not sync. Turn this off by removing
          EXPO_PUBLIC_LOCAL_ONLY from .env.local.
        </Notice>
      </Screen>
    );
  }

  return (
    <Screen>
      <Card>
        <Text variant="small">Signed in as</Text>
        <Text variant="h3">{email}</Text>
      </Card>

      <Card>
        <Text variant="h3">Sync</Text>
        <Tag tone={syncTone(sync)} label={describeSyncStatus(sync)} />
        {sync.error ? (
          <Notice tone="danger" title="Couldn't sync.">
            {sync.error}
          </Notice>
        ) : null}
        <View style={{ alignItems: 'flex-start', marginTop: 4 }}>
          <Button label="Sync now" variant="quiet" size="small" onPress={() => void syncEngine.syncNow()} loading={sync.state === 'syncing'} />
        </View>
      </Card>

      <Button label="Sign out" variant="danger" onPress={handleSignOut} />
    </Screen>
  );
}
