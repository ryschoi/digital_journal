import { useState } from 'react';
import { Modal, Pressable, ScrollView, TextInput, useWindowDimensions, View, type TextStyle } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { FEED_PAD, HEADER_ROW, PAD } from '@/components/BoardHeader';
import { Text } from '@/components/ui';
import { textOf, type PostContent, type SongSize } from '@/posts/types';
import { useTheme } from '@/theme/useTheme';

import { Glass, GlassButton } from './Glass';
import { Icon } from './Icon';
import { PostMedia } from './PostView';

// A writing surface, not a form field, so no browser focus outline.
const noOutline: TextStyle = { outlineWidth: 0 };

/** What's being posted, or a post being edited (`id`). */
export type Draft = { content: PostContent; id?: string };

/** The draft with what was chosen and typed: the note, a song's cover size, and where photos were taken. Blank fields are left out. */
function withTyped(content: PostContent, text: string, location: string, size: SongSize): PostContent {
  if (content.kind === 'note') return { ...content, text };
  const note = text.trim() ? text : undefined;
  if (content.kind === 'song') return { ...content, note, size: size === 'large' ? 'large' : undefined };
  return { ...content, note, location: location.trim() || undefined };
}

const SIZES: { size: SongSize; label: string }[] = [
  { size: 'default', label: 'Small cover' },
  { size: 'large', label: 'Large cover' },
];

/** A frosted pill for a song's cover size, like the board's other glass controls. */
function SizeSwitch({ value, onChange }: { value: SongSize; onChange: (size: SongSize) => void }) {
  const { colors, space, type } = useTheme();
  return (
    <Glass style={{ alignSelf: 'center', height: 36, borderRadius: 18, flexDirection: 'row', padding: 2, gap: 2 }}>
      {SIZES.map((s) => {
        const selected = s.size === value;
        return (
          <Pressable
            key={s.size}
            onPress={() => onChange(s.size)}
            accessibilityRole="tab"
            accessibilityState={{ selected }}
            style={({ pressed }) => ({
              height: 32,
              borderRadius: 16,
              paddingHorizontal: space[4],
              justifyContent: 'center',
              backgroundColor: selected ? colors.widgetFill : undefined,
              opacity: pressed ? 0.6 : 1,
            })}
          >
            <Text style={[type.label, { color: selected ? colors.onBoard : colors.onBoardMuted }]}>{s.label}</Text>
          </Pressable>
        );
      })}
    </Glass>
  );
}

/**
 * A sheet for writing a post: the song or photos at the top, as they'll look
 * in the feed, and the note to go with them; or just the note. Editing changes
 * only the words, never the date.
 */
export function Composer({ draft, onPost, onClose }: { draft: Draft | null; onPost: (draft: Draft) => void; onClose: () => void }) {
  return (
    <Modal visible={draft !== null} animationType="slide" presentationStyle="pageSheet" onRequestClose={onClose}>
      {/* Keyed so each draft starts from its own text. */}
      {draft ? <Sheet key={draft.id ?? draft.content.kind} draft={draft} onPost={onPost} onClose={onClose} /> : null}
    </Modal>
  );
}

function Sheet({ draft, onPost, onClose }: { draft: Draft; onPost: (draft: Draft) => void; onClose: () => void }) {
  const { colors, space, type } = useTheme();
  const insets = useSafeAreaInsets();
  const { width } = useWindowDimensions();
  const [text, setText] = useState(textOf(draft.content));
  const [location, setLocation] = useState(draft.content.kind === 'photo' ? (draft.content.location ?? '') : '');
  const [size, setSize] = useState<SongSize>(draft.content.kind === 'song' ? (draft.content.size ?? 'default') : 'default');
  const isNote = draft.content.kind === 'note';
  const canPost = !isNote || text.trim().length > 0;
  const editing = draft.id !== undefined;
  // The song or photos as they'll look, without what's being typed below.
  const media = draft.content.kind === 'note' ? null : { ...draft.content, note: undefined, location: undefined, size };

  return (
    <View style={{ flex: 1, backgroundColor: colors.board }}>
      <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', height: HEADER_ROW, marginTop: space[4], paddingHorizontal: PAD }}>
        <GlassButton label="Cancel" onPress={onClose} />
        <Text variant="label" style={{ color: colors.onBoard }}>
          {editing ? (isNote ? 'Edit note' : 'Edit Post') : 'New Post'}
        </Text>
        <View style={{ opacity: canPost ? 1 : 0.4 }} pointerEvents={canPost ? 'auto' : 'none'}>
          <GlassButton label={editing ? 'Save' : 'Post'} onPress={() => onPost({ ...draft, content: withTyped(draft.content, text, location, size) })} />
        </View>
      </View>

      <ScrollView
        // Keeps what's being typed above the keyboard.
        automaticallyAdjustKeyboardInsets
        keyboardShouldPersistTaps="handled"
        // The same side margins as the feed, so the preview is the size it will be.
        contentContainerStyle={{ paddingHorizontal: FEED_PAD, paddingTop: PAD, paddingBottom: insets.bottom + PAD, gap: space[5] }}
      >
        {media ? <PostMedia post={media} width={width - FEED_PAD * 2} /> : null}
        {draft.content.kind === 'song' ? <SizeSwitch value={size} onChange={setSize} /> : null}
        {draft.content.kind === 'photo' ? (
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: space[2] }}>
            <Icon ios="mappin.and.ellipse" material="location_on" size={16} color={colors.onBoardMuted} />
            <TextInput
              value={location}
              onChangeText={setLocation}
              placeholder="Add location"
              placeholderTextColor={colors.onBoardMuted}
              keyboardAppearance="dark"
              returnKeyType="done"
              autoCapitalize="words"
              maxLength={80}
              style={[type.body, { flex: 1, color: colors.onBoard, padding: 0 }, noOutline]}
            />
          </View>
        ) : null}
        <TextInput
          value={text}
          onChangeText={setText}
          // On a new post, straight to writing; when editing, wait to be asked.
          autoFocus={!editing}
          multiline
          scrollEnabled={false}
          keyboardAppearance="dark"
          placeholder={isNote ? 'What’s on your mind?' : 'Add a note…'}
          placeholderTextColor={colors.onBoardMuted}
          // A note is written in the type it's shown in.
          style={[isNote ? type.postCaption : type.body, { color: colors.onBoard, padding: 0, minHeight: isNote ? 160 : 60, textAlignVertical: 'top' }, noOutline]}
        />
      </ScrollView>
    </View>
  );
}
