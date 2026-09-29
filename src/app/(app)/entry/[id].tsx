import { Stack, router, useLocalSearchParams } from 'expo-router';
import { useEffect, useRef, useState } from 'react';
import { Alert, Platform, Pressable, TextInput, type TextStyle } from 'react-native';

import { Screen, Text } from '@/components/ui';
import { createEntry, deleteEntry, getEntry, updateEntry, type EntryContent } from '@/entries/entries';
import { useTheme } from '@/theme/useTheme';

const AUTOSAVE_MS = 600;

// The editor is a writing surface, not a form field, so no browser focus outline.
const noOutline: TextStyle = { outlineWidth: 0 };

function confirmDelete(onConfirm: () => void) {
  if (Platform.OS === 'web') {
    if (window.confirm('Delete this entry?')) onConfirm();
    return;
  }
  Alert.alert('Delete this entry?', undefined, [
    { text: 'Cancel', style: 'cancel' },
    { text: 'Delete', style: 'destructive', onPress: onConfirm },
  ]);
}

export default function EntryEditor() {
  const params = useLocalSearchParams<{ id: string }>();
  const { colors, type, space } = useTheme();

  // `new` means the entry is created on the first keystroke; after that we hold its real id.
  const idRef = useRef<string | null>(params.id === 'new' ? null : params.id);
  const [content, setContent] = useState<EntryContent>({ title: '', body: '' });
  const [loaded, setLoaded] = useState(params.id === 'new');
  const [saveState, setSaveState] = useState<'saved' | 'saving' | 'idle'>('idle');
  const saveTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const latest = useRef(content);

  useEffect(() => {
    if (params.id === 'new') return;
    getEntry(params.id).then((e) => {
      if (e) {
        latest.current = { title: e.title, body: e.body };
        setContent(latest.current);
      }
      setLoaded(true);
    });
  }, [params.id]);

  // Saves run one after another so a slow first save can't create the entry twice.
  const saving = useRef<Promise<void>>(Promise.resolve());

  function save() {
    saving.current = saving.current.then(async () => {
      const c = latest.current;
      if (!idRef.current) {
        if (!c.title && !c.body) return;
        idRef.current = (await createEntry(c)).id;
      } else {
        await updateEntry(idRef.current, c);
      }
      setSaveState('saved');
    });
    return saving.current;
  }

  function onChange(patch: Partial<EntryContent>) {
    latest.current = { ...latest.current, ...patch };
    setContent(latest.current);
    setSaveState('saving');
    if (saveTimer.current) clearTimeout(saveTimer.current);
    saveTimer.current = setTimeout(() => void save(), AUTOSAVE_MS);
  }

  // Flush any pending edit when leaving the screen.
  useEffect(
    () => () => {
      if (saveTimer.current) {
        clearTimeout(saveTimer.current);
        void save();
      }
    },
    [],
  );

  const remove = () =>
    confirmDelete(async () => {
      if (saveTimer.current) clearTimeout(saveTimer.current);
      saveTimer.current = null;
      if (idRef.current) await deleteEntry(idRef.current);
      router.back();
    });

  if (!loaded) return <Screen>{null}</Screen>;

  return (
    <Screen>
      <Stack.Screen
        options={{
          headerRight: () => (
            <Pressable onPress={remove} accessibilityRole="button">
              <Text variant="label" tone="danger">
                Delete
              </Text>
            </Pressable>
          ),
        }}
      />
      <Text variant="small">{saveState === 'saving' ? 'Saving…' : saveState === 'saved' ? 'Saved on this device' : ' '}</Text>
      <TextInput
        value={content.title}
        onChangeText={(title) => onChange({ title })}
        placeholder="Title"
        placeholderTextColor={colors.textMuted}
        style={[type.h1, { color: colors.text }, noOutline]}
      />
      {/* Entries use the serif reading style: text meant to be read, not scanned. */}
      <TextInput
        value={content.body}
        onChangeText={(body) => onChange({ body })}
        placeholder="Start writing…"
        placeholderTextColor={colors.textMuted}
        multiline
        autoFocus={params.id === 'new'}
        textAlignVertical="top"
        style={[type.reading, { color: colors.text, flex: 1, minHeight: 300, paddingBottom: space[7] }, noOutline]}
      />
    </Screen>
  );
}
