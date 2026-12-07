import { File, Paths } from 'expo-file-system';
import * as Sharing from 'expo-sharing';
import { useState } from 'react';
import { Alert, Platform, View } from 'react-native';

import { useAuth } from '@/auth/AuthProvider';
import { Button, Card, Notice, Screen, Tag, Text } from '@/components/ui';
import { localStore } from '@/db/localStore';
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

// TEMPORARY: saves every stored entry exactly as it is on the device (still encrypted, nothing readable) to one file and
// opens the share sheet, so a copy can be kept before signing up clears them. Remove once that's done.
async function exportEncryptedEntries(): Promise<string> {
  const entries = await localStore.listActive();
  const file = new File(Paths.cache, 'journal-encrypted-entries.json');
  file.create({ overwrite: true });
  file.write(JSON.stringify({ exportedAt: Date.now(), count: entries.length, entries }));
  if (await Sharing.isAvailableAsync()) await Sharing.shareAsync(file.uri, { mimeType: 'application/json' });
  return `${entries.length} entries`;
}

export default function Settings() {
  const { email, signOut } = useAuth();
  const [exporting, setExporting] = useState(false);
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
        <Card>
          <Text variant="h3">Export encrypted entries</Text>
          <Text tone="muted">Saves a copy of every entry on this device, still encrypted, to a file you can keep.</Text>
          <View style={{ alignItems: 'flex-start', marginTop: 4 }}>
            <Button
              label="Export"
              variant="secondary"
              size="small"
              loading={exporting}
              onPress={async () => {
                setExporting(true);
                try {
                  Alert.alert('Exported', await exportEncryptedEntries());
                } catch (e) {
                  Alert.alert('Could not export', e instanceof Error ? e.message : String(e));
                } finally {
                  setExporting(false);
                }
              }}
            />
          </View>
        </Card>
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
