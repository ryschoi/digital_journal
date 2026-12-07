import { useImperativeHandle, useRef, useState, type Ref } from 'react';
import { Alert, Modal, Pressable, ScrollView, TextInput, useWindowDimensions, View, type TextStyle } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { FEED_PAD, PAD } from '@/components/BoardHeader';
import { MAX_PHOTOS, pickPhotos } from '@/posts/photo';
import type { SongInfo } from '@/posts/song';
import { Text } from '@/components/ui';
import { textOf, type Photo, type PostContent, type SongSize } from '@/posts/types';
import { useTheme } from '@/theme/useTheme';

import { GlassButton } from './Glass';
import { Icon } from './Icon';
import { DateField } from './DateField';
import { PhotoSongField } from './PhotoSongField';
import { Photos, photosHeight, PostMedia } from './PostView';
import { SheetToolbar } from './SheetToolbar';
import { SizeSwitch } from './SizeSwitch';

// A writing surface, not a form field, so no browser focus outline.
const noOutline: TextStyle = { outlineWidth: 0 };

/** From Figma (130:123): a photo post's sheet has 20pt margins, and its preview is about three-quarters of the width between them. */
const PHOTO_SHEET_PAD = 20;
const PREVIEW_SCALE = 0.76;

/** The sheet's title while editing, by what's being edited. */
const EDIT_TITLES: Record<PostContent['kind'], string> = { note: 'Edit note', song: 'Edit music', photo: 'Edit post' };

/** The sheet's title for a new post, by what's being posted. */
const NEW_TITLES: Record<PostContent['kind'], string> = { note: 'New Note', song: 'New Song', photo: 'New Photo' };

/** What's being posted, or a post being edited (`id`, with its current date as `createdAt`). */
export type Draft = { content: PostContent; id?: string; createdAt?: number };

/** The draft with what was chosen and typed: the note, a song's cover size, and the photos, where they were taken and their song. Blank fields are left out. */
function withTyped(content: PostContent, text: string, location: string, size: SongSize, song: SongInfo | undefined, photos: Photo[], date: number | undefined): PostContent {
  if (content.kind === 'note') return { ...content, text, song, date };
  const note = text.trim() ? text : undefined;
  if (content.kind === 'song') return { ...content, note, size: size === 'large' ? 'large' : undefined, date };
  return { ...content, photos, note, location: location.trim() || undefined, song, date };
}

/** A batch's cards are this much of the screen's width, so the next one's edge shows; and the space between them. */
const CARD_SCALE = 0.86;
const CARD_GAP = 12;

/** What a sheet inside a batch (see `BatchSheet`) gives back when the batch is posted: its draft, with what was typed and chosen. */
export type SheetHandle = { build: () => Draft };

/**
 * A sheet for writing a post: the song or photos at the top, as they'll look
 * in the feed, and the note to go with them; or just the note. More photos can be
 * added from the button on them, and each one removed from its corner. The date can be set; it's left alone unless it's changed.
 */
export function Composer({
  draft,
  batch,
  onPost,
  onPostBatch,
  onClose,
}: {
  draft: Draft | null;
  /** Several new posts written side by side, swiped between (photos picked together), posted all at once. */
  batch?: Draft[] | null;
  onPost: (draft: Draft) => void;
  onPostBatch?: (drafts: Draft[]) => void;
  onClose: () => void;
}) {
  return (
    <Modal visible={draft !== null || !!batch} animationType="slide" presentationStyle="pageSheet" onRequestClose={onClose}>
      {/* Keyed so each draft starts from its own text. */}
      {batch ? (
        <BatchSheet drafts={batch} onPost={onPostBatch ?? (() => {})} onClose={onClose} />
      ) : draft ? (
        <Sheet key={draft.id ?? draft.content.kind} draft={draft} onPost={onPost} onClose={onClose} />
      ) : null}
    </Modal>
  );
}

/**
 * Several new posts, each in the post sheet as usual, laid side by side to swipe between, with dots under the title for where you
 * are. Posting posts them all, each as it's written; cancelling drops them all.
 */
function BatchSheet({ drafts, onPost, onClose }: { drafts: Draft[]; onPost: (drafts: Draft[]) => void; onClose: () => void }) {
  const { colors } = useTheme();
  const { width } = useWindowDimensions();
  const [height, setHeight] = useState(0);
  const [index, setIndex] = useState(0);
  // Each is a card a little narrower than the screen, so the edges of the ones either side show, and the cards sit apart.
  const page = Math.round(width * CARD_SCALE);
  const step = page + CARD_GAP;
  const side = (width - page) / 2;
  const sheets = useRef<(SheetHandle | null)[]>([]);

  const post = () => onPost(sheets.current.flatMap((s) => (s ? [s.build()] : [])));

  return (
    <View style={{ flex: 1, backgroundColor: colors.board }}>
      <SheetToolbar title={`New Photo (${index + 1} of ${drafts.length})`} doneLabel={`Post ${drafts.length}`} canDone onCancel={onClose} onDone={post} />
      {/* Where you are among them. */}
      <View style={{ flexDirection: 'row', justifyContent: 'center', gap: 6, paddingTop: 10, paddingBottom: 4 }}>
        {drafts.map((_, i) => (
          <View key={i} style={{ width: 6, height: 6, borderRadius: 3, backgroundColor: i === index ? colors.onBoard : colors.onBoardMuted, opacity: i === index ? 1 : 0.4 }} />
        ))}
      </View>
      <View style={{ flex: 1 }} onLayout={(e) => setHeight(e.nativeEvent.layout.height)}>
        {height > 0 ? (
          <ScrollView
            horizontal
            snapToInterval={step}
            decelerationRate="fast"
            showsHorizontalScrollIndicator={false}
            keyboardShouldPersistTaps="handled"
            contentContainerStyle={{ paddingHorizontal: side - CARD_GAP / 2 }}
            onMomentumScrollEnd={(e) => setIndex(Math.min(drafts.length - 1, Math.max(0, Math.round(e.nativeEvent.contentOffset.x / step))))}
          >
            {drafts.map((d, i) => (
              <View
                key={i}
                style={{
                  width: page,
                  height,
                  marginHorizontal: CARD_GAP / 2,
                  borderRadius: 28,
                  overflow: 'hidden',
                  backgroundColor: colors.widgetFill,
                  // The ones not in front are dimmed a little, as well as cut off.
                  opacity: i === index ? 1 : 0.55,
                }}
              >
                <Sheet embedded pageWidth={page} ref={(s) => void (sheets.current[i] = s)} draft={d} onPost={() => {}} onClose={onClose} />
              </View>
            ))}
          </ScrollView>
        ) : null}
      </View>
    </View>
  );
}

function Sheet({
  draft,
  onPost,
  onClose,
  embedded = false,
  pageWidth,
  ref,
}: {
  draft: Draft;
  onPost: (draft: Draft) => void;
  onClose: () => void;
  /** One of a batch's pages: no toolbar of its own, and it hands over its draft when asked (`ref`). */
  embedded?: boolean;
  /** How wide it's laid out, when that's less than the screen (a batch's cards, which show the next one's edge). */
  pageWidth?: number;
  ref?: Ref<SheetHandle>;
}) {
  const { colors, space, type } = useTheme();
  const insets = useSafeAreaInsets();
  const screen = useWindowDimensions();
  // As wide as the screen, or the card it's laid out in, when it's one of a batch's.
  const width = pageWidth ?? screen.width;
  const [text, setText] = useState(textOf(draft.content));
  // Location's field is hidden for now; a post that already has one keeps it.
  const [location] = useState(draft.content.kind === 'photo' ? (draft.content.location ?? '') : '');
  const [size, setSize] = useState<SongSize>(draft.content.kind === 'song' ? (draft.content.size ?? 'default') : 'default');
  // The song added to photos or a note.
  const [photoSong, setPhotoSong] = useState<SongInfo | undefined>(draft.content.kind === 'song' ? undefined : draft.content.song);
  const [photos, setPhotos] = useState<Photo[]>(draft.content.kind === 'photo' ? draft.content.photos : []);
  const isNote = draft.content.kind === 'note';
  const canPost = !isNote || text.trim().length > 0;
  const editing = draft.id !== undefined;
  // The post's date: what it was (or now, for a new post), and whether it's been changed. Only a changed date is saved.
  const [shownDate, setShownDate] = useState(() => draft.createdAt ?? Date.now());
  // When the sheet opened, to tell whether the date shown is today's.
  const [opened] = useState(() => Date.now());
  const [dateChanged, setDateChanged] = useState(false);
  const date = dateChanged ? shownDate : draft.content.date;
  // When the earliest of the photos was taken, if they say.
  const takenTimes = photos.flatMap((p) => (p.takenAt === undefined ? [] : [p.takenAt]));
  const taken = takenTimes.length > 0 ? Math.min(...takenTimes) : undefined;
  // The date, and a link under it to jump to the date the photo was taken, or to today: whichever isn't what's shown.
  const sameDay = (a: number, b: number) => new Date(a).toDateString() === new Date(b).toDateString();
  const shortcut =
    taken !== undefined && shownDate !== taken
      ? { label: 'Use date photo was taken', to: () => taken }
      : !sameDay(shownDate, opened)
        ? { label: "Use today's date", to: () => opened }
        : null;
  const setDate = (d: number) => {
    setShownDate(d);
    setDateChanged(true);
  };
  useImperativeHandle(ref, () => ({ build: () => ({ ...draft, content: withTyped(draft.content, text, location, size, photoSong, photos, date) }) }));
  // The song as it'll look, without what's being typed below. (Photos have their own layout.)
  const dateField = (
    <View style={{ marginTop: space[3], gap: space[2] }}>
      <DateField value={shownDate} onChange={setDate} />
      {shortcut ? (
        <Pressable onPress={() => setDate(shortcut.to())} accessibilityRole="button" hitSlop={8} style={{ alignSelf: 'flex-start', paddingHorizontal: 20 }}>
          <Text variant="label" style={{ color: colors.onBoardSelected, fontSize: 16, lineHeight: 22 }}>
            {shortcut.label}
          </Text>
        </Pressable>
      ) : null}
    </View>
  );
  const media = draft.content.kind === 'song' ? { ...draft.content, note: undefined, size } : null;
  // The photos' preview is smaller than in the feed, to leave room for the rows below it.
  const previewWidth = Math.round((width - PHOTO_SHEET_PAD * 2) * PREVIEW_SCALE);

  // The system picker can't open with these already selected, so what's picked is added after them rather than replacing them.
  async function addPhotos() {
    const room = MAX_PHOTOS - photos.length;
    if (room <= 0) {
      Alert.alert(`A post holds up to ${MAX_PHOTOS} photos`, 'Remove one to add another.');
      return;
    }
    try {
      const picked = await pickPhotos(room);
      if (picked.length > 0) setPhotos((now) => [...now, ...picked].slice(0, MAX_PHOTOS));
    } catch (e) {
      Alert.alert("Couldn't add the photo", e instanceof Error ? e.message : String(e));
    }
  }

  return (
    <View style={{ flex: 1, backgroundColor: embedded ? 'transparent' : colors.board }}>
      {embedded ? null : (
        <SheetToolbar
          title={editing ? EDIT_TITLES[draft.content.kind] : NEW_TITLES[draft.content.kind]}
          doneLabel={editing ? 'Save' : 'Post'}
          canDone={canPost}
          onCancel={onClose}
          onDone={() => onPost({ ...draft, content: withTyped(draft.content, text, location, size, photoSong, photos, date) })}
        />
      )}

      {draft.content.kind === 'photo' ? (
        <ScrollView
          // Keeps what's being typed above the keyboard.
          automaticallyAdjustKeyboardInsets
          keyboardShouldPersistTaps="handled"
          // From Figma (130:123): a smaller preview, then the caption and a row each for the song and location.
          contentContainerStyle={{ paddingHorizontal: PHOTO_SHEET_PAD, paddingTop: space[6], paddingBottom: insets.bottom + PAD }}
        >
          <View style={{ alignSelf: 'center' }}>
            <Photos
              photos={photos}
              width={previewWidth}
              // A photo post keeps at least one.
              overlay={
                photos.length > 1
                  ? (i) => (
                      <View style={{ position: 'absolute', top: 8, right: 8 }}>
                        <GlassButton
                          icon={<Icon ios="xmark" material="close" size={14} color={colors.onBoard} />}
                          onPress={() => setPhotos((now) => now.filter((_, j) => j !== i))}
                          accessibilityLabel={`Remove photo ${i + 1}`}
                        />
                      </View>
                    )
                  : undefined
              }
            />
            {/* In the photo's bottom-right corner (above the dots, when there are several). */}
            <View style={{ position: 'absolute', right: 8, top: photosHeight(photos, previewWidth) - 36 - 8 }}>
              <GlassButton
                icon={<Icon ios="plus" material="add" size={16} color={colors.onBoard} />}
                onPress={() => void addPhotos()}
                accessibilityLabel="Add photos"
              />
            </View>
            {/* The song, centered under the photos: the one added, or what's playing and a paste button to add one. */}
            <View style={{ marginTop: space[3], width: previewWidth }}>
              <PhotoSongField song={photoSong} onChange={setPhotoSong} />
            </View>
          </View>
          <TextInput
            value={text}
            onChangeText={setText}
            // Waits to be asked, so the keyboard doesn't cover the photos and song.
            multiline
            scrollEnabled={false}
            keyboardAppearance="dark"
            placeholder="Add caption"
            placeholderTextColor={colors.onBoardMuted}
            style={[type.composerLabel, { color: colors.onBoard, padding: 0, marginTop: 20, minHeight: 44, textAlignVertical: 'top' }, noOutline]}
          />
          {dateField}
        </ScrollView>
      ) : (
        <ScrollView
          // Keeps what's being typed above the keyboard.
          automaticallyAdjustKeyboardInsets
          keyboardShouldPersistTaps="handled"
          // The same side margins as the feed, so the preview is the size it will be.
          contentContainerStyle={{ paddingHorizontal: FEED_PAD, paddingTop: PAD, paddingBottom: insets.bottom + PAD, gap: space[5] }}
        >
          {media ? <PostMedia post={media} width={width - FEED_PAD * 2} /> : null}
          {/* A note can have a song too, above its words as in the feed. */}
          {isNote ? <PhotoSongField song={photoSong} onChange={setPhotoSong} /> : null}
          {draft.content.kind === 'song' ? <SizeSwitch value={size} onChange={setSize} /> : null}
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
            style={[isNote ? type.postCaption : type.sheetBody, { color: colors.onBoard, padding: 0, minHeight: isNote ? 160 : 60, textAlignVertical: 'top' }, noOutline]}
          />
          {dateField}
        </ScrollView>
      )}
    </View>
  );
}
