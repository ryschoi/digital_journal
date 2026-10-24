import { useState } from 'react';
import { Modal, ScrollView, TextInput, useWindowDimensions, View, type TextStyle } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { HEADER_ROW, PAD } from '@/components/BoardHeader';
import { Text } from '@/components/ui';
import { textOf, type PostContent } from '@/posts/types';
import { useTheme } from '@/theme/useTheme';

import { GlassButton } from './Glass';
import { PostBody } from './PostView';

// A writing surface, not a form field, so no browser focus outline.
const noOutline: TextStyle = { outlineWidth: 0 };

/** What's being posted, or a post being edited (`id`). */
export type Draft = { content: PostContent; id?: string };

const withText = (content: PostContent, text: string): PostContent =>
  content.kind === 'note' ? { ...content, text } : { ...content, note: text.trim() ? text : undefined };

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
  const isNote = draft.content.kind === 'note';
  const canPost = !isNote || text.trim().length > 0;
  const editing = draft.id !== undefined;
  // The song or photos, shown without the note, since that's being written below.
  const media = draft.content.kind === 'note' ? null : { ...draft.content, note: undefined };

  return (
    <View style={{ flex: 1, backgroundColor: colors.board }}>
      <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', height: HEADER_ROW, marginTop: space[4], paddingHorizontal: PAD }}>
        <GlassButton label="Cancel" onPress={onClose} />
        <Text variant="label" style={{ color: colors.onBoard }}>
          {editing ? 'Edit Post' : 'New Post'}
        </Text>
        <View style={{ opacity: canPost ? 1 : 0.4 }} pointerEvents={canPost ? 'auto' : 'none'}>
          <GlassButton label={editing ? 'Save' : 'Post'} onPress={() => onPost({ ...draft, content: withText(draft.content, text) })} />
        </View>
      </View>

      <ScrollView
        // Keeps what's being typed above the keyboard.
        automaticallyAdjustKeyboardInsets
        keyboardShouldPersistTaps="handled"
        contentContainerStyle={{ padding: PAD, paddingBottom: insets.bottom + PAD, gap: space[5] }}
      >
        {media ? <PostBody post={media} width={width - PAD * 2} /> : null}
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
          style={[isNote ? type.reading : type.body, { color: colors.onBoard, padding: 0, minHeight: isNote ? 160 : 60, textAlignVertical: 'top' }, noOutline]}
        />
      </ScrollView>
    </View>
  );
}
