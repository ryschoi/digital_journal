import { Link, Stack, router } from 'expo-router';
import { FlatList, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { Button, Card, Tag, Text } from '@/components/ui';
import type { Entry } from '@/entries/entries';
import { useEntries } from '@/entries/useEntries';
import { describeSyncStatus, syncTone, useSyncStatus } from '@/sync/useSyncStatus';
import { useTheme } from '@/theme/useTheme';

const formatDate = (ms: number) =>
  new Date(ms).toLocaleDateString(undefined, { weekday: 'long', month: 'long', day: 'numeric', year: 'numeric' });

function EntryCard({ entry }: { entry: Entry }) {
  return (
    <Card onPress={() => router.push({ pathname: '/entry/[id]', params: { id: entry.id } })}>
      <Text variant="small">{formatDate(entry.createdAt)}</Text>
      <Text variant="h2" numberOfLines={1}>
        {entry.title || 'Untitled'}
      </Text>
      {entry.body ? (
        <Text tone="muted" numberOfLines={2}>
          {entry.body}
        </Text>
      ) : null}
    </Card>
  );
}

function EmptyState() {
  const { space } = useTheme();
  return (
    <View style={{ paddingVertical: space[7], gap: space[2] }}>
      <Text variant="h2">A quiet place to begin.</Text>
      <Text tone="muted">Your entries will collect here. Only you can read them.</Text>
    </View>
  );
}

export default function EntryList() {
  const { entries, loading } = useEntries();
  const sync = useSyncStatus();
  const { colors, space } = useTheme();

  return (
    <SafeAreaView style={{ flex: 1, backgroundColor: colors.bg }} edges={['bottom', 'left', 'right']}>
      <Stack.Screen
        options={{
          headerRight: () => (
            <Link href="/settings">
              <Text variant="label" tone="muted">
                Settings
              </Text>
            </Link>
          ),
        }}
      />
      <View style={{ flex: 1, width: '100%', maxWidth: 720, alignSelf: 'center', paddingHorizontal: space[5], paddingTop: space[3], gap: space[4] }}>
        <Tag tone={syncTone(sync)} label={describeSyncStatus(sync)} />
        <FlatList
          data={entries}
          keyExtractor={(e) => e.id}
          renderItem={({ item }) => <EntryCard entry={item} />}
          ItemSeparatorComponent={() => <View style={{ height: space[4] }} />}
          ListEmptyComponent={loading ? null : <EmptyState />}
          contentContainerStyle={{ paddingBottom: space[4] }}
          // Leave room for the card shadows at the edges.
          style={{ marginHorizontal: -space[1], paddingHorizontal: space[1] }}
        />
        <View style={{ paddingBottom: space[5] }}>
          <Button label="New entry" onPress={() => router.push({ pathname: '/entry/[id]', params: { id: 'new' } })} />
        </View>
      </View>
    </SafeAreaView>
  );
}
