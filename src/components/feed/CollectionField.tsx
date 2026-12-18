import { useState } from 'react';
import { Pressable, ScrollView, Text as RNText, View } from 'react-native';

import { CollectionChooser, type CollectionChoice } from '@/components/collections/CollectionPicker';
import { useJournal } from '@/posts/usePosts';
import { PRESSED_OPACITY } from '@/theme/controls';
import { useTheme } from '@/theme/useTheme';

import { Icon } from './Icon';

/**
 * In the post sheet, above the date: which collections the new post goes in. A row that opens the collections sheet (to tick
 * them, or start a new one), and under it a chip for each collection, to tap in or out without opening it; new ones come
 * first. They're saved with the post.
 */
export function CollectionField({ value, onChange }: { value: CollectionChoice; onChange: (choice: CollectionChoice) => void }) {
  const { colors, space, type, radius } = useTheme();
  const { posts, collections } = useJournal();
  const [open, setOpen] = useState(false);
  const toggle = (id: string) =>
    onChange({ ...value, ids: value.ids.includes(id) ? value.ids.filter((i) => i !== id) : [...value.ids, id] });
  const chip = (key: string, name: string, on: boolean, onPress: () => void) => (
    <Pressable
      key={key}
      onPress={onPress}
      accessibilityRole="checkbox"
      accessibilityState={{ checked: on }}
      accessibilityLabel={name}
      style={({ pressed }) => ({
        opacity: pressed ? PRESSED_OPACITY : 1,
        flexDirection: 'row',
        alignItems: 'center',
        gap: space[1],
        maxWidth: 200,
        borderRadius: radius.pill,
        backgroundColor: on ? colors.onBoard : colors.widgetFill,
        paddingHorizontal: space[3],
        paddingVertical: space[2],
      })}
    >
      {on ? <Icon ios="checkmark" material="check" size={12} color={colors.board} /> : null}
      <RNText numberOfLines={1} style={[type.subhead, { color: on ? colors.board : colors.onBoard }]}>
        {name}
      </RNText>
    </Pressable>
  );
  return (
    // Its own box, so the chips stay close under the row whatever space the sheet puts round the field.
    <View style={{ gap: space[2] }}>
      <Pressable
        onPress={() => setOpen(true)}
        accessibilityRole="button"
        accessibilityLabel="Add to Collection"
        style={({ pressed }) => ({
          opacity: pressed ? PRESSED_OPACITY : 1,
          flexDirection: 'row',
          alignItems: 'center',
          gap: space[3],
          paddingTop: 16,
          paddingBottom: 8,
        })}
      >
        {/* Nudged in a little, to look in line with the date below it. */}
        <View style={{ marginLeft: 2 }}>
          <Icon ios="rectangle.stack.badge.plus" material="library_add" size={18} color={colors.onBoard} />
        </View>
        <View style={{ flex: 1 }}>
          <RNText numberOfLines={1} style={[type.sheetBody, { color: colors.onBoard }]}>
            Add to Collection
          </RNText>
        </View>
        <Icon ios="chevron.right" material="chevron_right" size={14} color={colors.onBoardMuted} />
      </Pressable>
      {collections.length > 0 || value.added.length > 0 ? (
        <ScrollView
          horizontal
          showsHorizontalScrollIndicator={false}
          keyboardShouldPersistTaps="handled"
          contentContainerStyle={{ gap: space[2] }}
        >
          {value.added.map((name, i) => chip(`new-${i}`, name, true, () => onChange({ ...value, added: value.added.filter((_, j) => j !== i) })))}
          {/* As on the collections page: most recently changed first. */}
          {[...collections].sort((a, b) => b.updatedAt - a.updatedAt).map((c) => chip(c.id, c.name, value.ids.includes(c.id), () => toggle(c.id)))}
        </ScrollView>
      ) : null}
      <CollectionChooser
        visible={open}
        chosen={value}
        posts={posts}
        collections={collections}
        onDone={(choice) => {
          setOpen(false);
          onChange(choice);
        }}
        onClose={() => setOpen(false)}
      />
    </View>
  );
}
