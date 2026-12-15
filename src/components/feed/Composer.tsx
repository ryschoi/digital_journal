import { Image } from 'expo-image';
import * as Haptics from 'expo-haptics';
import { useEffect, useImperativeHandle, useRef, useState, type Ref } from 'react';
import {
  Alert,
  Keyboard,
  LayoutAnimation,
  Modal,
  Pressable,
  ScrollView,
  Text as RNText,
  TextInput,
  useWindowDimensions,
  View,
  type ScrollViewInstance,
  type TextStyle,
} from 'react-native';
import Animated, { LayoutAnimationConfig, useAnimatedStyle, useSharedValue, withSpring, withTiming, FadeOut } from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { FEED_PAD, PAD } from '@/components/BoardHeader';
import { NO_COLLECTIONS, type CollectionChoice } from '@/components/collections/CollectionPicker';
import { MAX_PHOTOS, pickPhotos } from '@/posts/photo';
import type { SongInfo } from '@/posts/song';
import { Text } from '@/components/ui';
import { textOf, type Photo, type PostContent, type SongPost } from '@/posts/types';
import { BUTTON_SIZE, PRESSED_OPACITY, TEXT_HIT_SLOP } from '@/theme/controls';
import { useTheme } from '@/theme/useTheme';

import { GlassButton } from './Glass';
import { CollectionField } from './CollectionField';
import { DateField } from './DateField';
import { PhotoSongField } from './PhotoSongField';
import { showActionSheet } from './postActions';
import { photoUri, Photos, photosHeight, SongCard, type ShowPage } from './PostView';
import { SheetToolbar } from './SheetToolbar';

// A writing surface, not a form field, so no browser focus outline.
const noOutline: TextStyle = { outlineWidth: 0 };

/** From Figma (130:123): a photo post's sheet has 20pt margins, and its preview is about three-quarters of the width between them. */
const PHOTO_SHEET_PAD = 20;
const PREVIEW_SCALE = 0.76;

/** The sheet's title while editing, by what's being edited. */
const EDIT_TITLES: Record<PostContent['kind'], string> = {
  note: 'Edit note',
  song: 'Edit music',
  photo: 'Edit post',
};

/** The sheet's title for a new post, by what's being posted. */
const NEW_TITLES: Record<PostContent['kind'], string> = {
  note: 'New Note',
  song: 'New Song',
  photo: 'New Photo',
};

/**
 * What's being posted, or a post being edited (`id`, with its current date as `createdAt`). A new post can be put in
 * collections as it's posted (`collections`).
 */
export type Draft<C extends DraftContent = DraftContent> = { content: C; id?: string; createdAt?: number; collections?: CollectionChoice };
/** A new song post, before its song's been added in the sheet. */
export type NewSong = Omit<SongPost, 'song'> & { song?: undefined };
export type DraftContent = PostContent | NewSong;
/** A draft that can be saved: a song post has its song. What the sheet hands back when it's posted. */
export type ReadyDraft = Draft<PostContent>;

/** What a draft says: a note's text, or the note written with a song or photos. */
const textOfDraft = (c: DraftContent) => (c.kind === 'note' ? c.text : (c.note ?? ''));

/**
 * The draft with what was chosen and typed: the note, the song, and the photos and where they were taken. Blank fields are
 * left out. A song post's song is there by the time it's posted (it can't be before).
 */
function withTyped(
  content: DraftContent,
  text: string,
  location: string,
  song: SongInfo | undefined,
  photos: Photo[],
  date: number | undefined,
): PostContent {
  if (content.kind === 'note') return { ...content, text, song, date };
  const note = text.trim() ? text : undefined;
  if (content.kind === 'song') return { ...content, song: song!, note, date };
  return {
    ...content,
    photos,
    note,
    location: location.trim() || undefined,
    song,
    date,
  };
}

/** The size of each photo in a batch's strip. */
const THUMB = 52;
/**
 * How the photos of a stack lie, front first: a little turn and shift each, like a pile on a table. Three piles, by post, so a
 * row of stacks doesn't look stamped out.
 */
const STACK_POSES = [
  [
    { r: 1.5, x: 0, y: 0 },
    { r: -11, x: -9, y: -1 },
    { r: 9, x: 9, y: -3 },
  ],
  [
    { r: -1.5, x: 0, y: 0 },
    { r: 8, x: 8, y: -2 },
    { r: -12, x: -9, y: 2 },
  ],
  [
    { r: 0, x: 0, y: 0 },
    { r: -8, x: -6, y: -4 },
    { r: 12, x: 8, y: 1 },
  ],
];
/** A spring like the system's own: quick, with a little give at the end. */
const SPRING = { damping: 16, stiffness: 220, mass: 1 };
/** The same, for the system's layout animations (tiles making room for each other). */
const LAYOUT_SPRING = {
  duration: 380,
  create: { type: 'spring' as const, property: 'opacity' as const, springDamping: 0.8 },
  update: { type: 'spring' as const, springDamping: 0.8 },
  delete: { type: 'spring' as const, property: 'opacity' as const, springDamping: 0.8 },
};

/** What a sheet inside a batch (see `BatchSheet`) gives back when the batch is posted: its draft, with what was typed and chosen. */
export type SheetHandle = { build: () => ReadyDraft };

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
  /** Several new posts written side by side, swiped between (photos picked together; some can be joined into one post), posted all at once. */
  batch?: ReadyDraft[] | null;
  onPost: (draft: ReadyDraft) => void;
  onPostBatch?: (drafts: ReadyDraft[]) => void;
  onClose: () => void;
}) {
  const { colors } = useTheme();
  return (
    // backdropColor: the sheet's own colour, or the Modal's default white shows round its corners.
    <Modal visible={draft !== null || !!batch} animationType="slide" presentationStyle="pageSheet" backdropColor={colors.board} onRequestClose={onClose}>
      {/* Keyed so each draft starts from its own text. */}
      {batch ? (
        <BatchSheet drafts={batch} onPost={onPostBatch ?? (() => {})} onClose={onClose} />
      ) : draft ? (
        <Sheet key={draft.id ?? draft.content.kind} draft={draft} onPost={onPost} onClose={onClose} />
      ) : null}
    </Modal>
  );
}

/** One of a batch's posts, with a key that changes when it's joined or split, so its sheet starts over from the new draft. */
type BatchPost = { key: number; draft: ReadyDraft; /** Which photo its carousel opens on: the first one just added, after a join. */ showPhoto?: number };

const photosOf = (d: ReadyDraft): Photo[] => (d.content.kind === 'photo' ? d.content.photos : []);

/** A photo added to a stack grows in from a little under its size, with a spring, but only a little. */
const dropIn = () => {
  'worklet';
  return {
    initialValues: { opacity: 0, transform: [{ scale: 0.82 }] },
    animations: { opacity: withTiming(1, { duration: 140 }), transform: [{ scale: withSpring(1, SPRING) }] },
  };
};

/**
 * One photo in a stack in the batch's strip. It springs to where it lies when that changes (the one in front goes, so the next
 * comes forward), and a photo added to the stack grows in a little with a spring, and one taken out fades away.
 */
function StackLayer({
  photo,
  pose,
  front,
  open,
  depth,
}: {
  photo: Photo;
  pose: { r: number; x: number; y: number };
  front: boolean;
  open: boolean;
  depth: number;
}) {
  const { colors } = useTheme();
  const r = useSharedValue(pose.r);
  const x = useSharedValue(pose.x);
  const y = useSharedValue(pose.y);
  useEffect(() => {
    r.value = withSpring(pose.r, SPRING);
    x.value = withSpring(pose.x, SPRING);
    y.value = withSpring(pose.y, SPRING);
  }, [pose.r, pose.x, pose.y, r, x, y]);
  const moving = useAnimatedStyle(() => ({ transform: [{ translateX: x.value }, { translateY: y.value }, { rotate: `${r.value}deg` }] }));
  return (
    <Animated.View
      entering={dropIn}
      exiting={FadeOut.duration(120)}
      style={{ position: 'absolute', alignSelf: 'center', top: '50%', marginTop: -THUMB / 2, zIndex: depth }}
    >
      <Animated.View
        style={[
          {
            width: THUMB,
            height: THUMB,
            borderRadius: 12,
            overflow: 'hidden',
            borderWidth: 2,
            // The ring shows the open post on the photo in front; the rest are edged in the board's colour to set them apart.
            borderColor: open && front ? colors.onBoardSelected : colors.board,
          },
          moving,
        ]}
      >
        <Image source={{ uri: photoUri(photo) }} contentFit="cover" style={{ flex: 1 }} />
      </Animated.View>
    </Animated.View>
  );
}

/** On another post's tile in a batch's strip: adds that post's photos to the open one. A small glass +, on the tile's bottom-right corner. */
function AddBadge({ onPress, label }: { onPress: () => void; label: string }) {
  return (
    <View style={{ position: 'absolute', right: -6, bottom: -6 }}>
      <GlassButton ios="plus" material="add" size="small" onPress={onPress} accessibilityLabel={label} />
    </View>
  );
}

/**
 * Several new posts, written in the post sheet as usual and swiped between. A strip under the title has one tile per post: a post
 * of several photos (a carousel) is a stack of them. The open post's tile is ringed; tapping a tile opens its post. The link on
 * another tile adds that whole post's photos to the open one; the link on the open post's tile, when it has several photos,
 * splits it back into one post a photo. The strip follows the page you swipe to. Posting posts them all, each as it's written;
 * cancelling drops them all.
 */
function BatchSheet({ drafts, onPost, onClose }: { drafts: ReadyDraft[]; onPost: (drafts: ReadyDraft[]) => void; onClose: () => void }) {
  const { colors, type } = useTheme();
  const { width } = useWindowDimensions();
  const nextKey = useRef(drafts.length);
  const [posts, setPosts] = useState<BatchPost[]>(() => drafts.map((draft, key) => ({ key, draft })));
  const [index, setIndex] = useState(0);
  const [height, setHeight] = useState(0);
  // Each post's photos as they are now, as ones are removed in its sheet, so its tile in the strip follows.
  const [live, setLive] = useState<Record<number, Photo[]>>({});
  const sheets = useRef<(SheetHandle | null)[]>([]);
  const pager = useRef<ScrollViewInstance>(null);
  const strip = useRef<ScrollViewInstance>(null);
  const groupX = useRef<number[]>([]);

  // What's been typed so far, so a post that's joined or split keeps it.
  const current = (): BatchPost[] =>
    posts.map((p, i) => ({
      ...p,
      draft: sheets.current[i]?.build() ?? p.draft,
    }));
  const post = () => onPost(current().map((p) => p.draft));

  // After a join or split the pager is made afresh, at its first page: back to the open one.
  const postKeys = posts.map((p) => p.key).join(',');
  useEffect(() => {
    pager.current?.scrollTo({ x: index * width, animated: false });
    // Only when the posts change, not as the open one does (swiping and tapping move the pager themselves).
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [postKeys, height > 0]);

  const go = (i: number, animated: boolean) => {
    setIndex(i);
    pager.current?.scrollTo({ x: i * width, animated });
    strip.current?.scrollTo({
      x: Math.max(0, (groupX.current[i] ?? 0) - 20),
      animated: true,
    });
  };

  // All of post `i`'s photos into the open post, after its own, and its note and song with them; the post `i` is dropped.
  const addToOpen = (i: number) => {
    const now = current();
    const into = now[index].draft;
    const from = now[i].draft;
    if (into.content.kind !== 'photo' || from.content.kind !== 'photo' || i === index) return;
    const photos = [...into.content.photos, ...from.content.photos];
    if (photos.length > MAX_PHOTOS) {
      Alert.alert(`A post holds up to ${MAX_PHOTOS} photos`, 'Take some out to add these.');
      return;
    }
    const note = [textOf(into.content), textOf(from.content)].filter((t) => t.trim()).join('\n\n');
    const merged: BatchPost = {
      key: nextKey.current++,
      showPhoto: into.content.photos.length,
      draft: {
        ...into,
        content: {
          ...into.content,
          photos,
          note: note || undefined,
          song: into.content.song ?? from.content.song,
        },
      },
    };
    LayoutAnimation.configureNext(LAYOUT_SPRING);
    setPosts(now.flatMap((p, j) => (j === index ? [merged] : j === i ? [] : [p])));
    // Dropping a post before the open one moves it up a place.
    setIndex(i < index ? index - 1 : index);
  };

  // A photo the open post's sheet has just let go of, as a post of its own just after it, without a note or song. The open post and its
  // sheet are left as they are, so only the strip changes.
  const splitOff = (photo: Photo) => {
    const open = posts[index].draft;
    if (open.content.kind !== 'photo') return;
    const out: BatchPost = { key: nextKey.current++, draft: { ...open, content: { ...open.content, photos: [photo], note: undefined, song: undefined } } };
    LayoutAnimation.configureNext(LAYOUT_SPRING);
    setPosts([...posts.slice(0, index + 1), out, ...posts.slice(index + 1)]);
  };

  // A post of one photo, taken out of the batch by its photo's x (there's no stack to take the photo out of).
  const remove = (i: number) => {
    LayoutAnimation.configureNext(LAYOUT_SPRING);
    setPosts(posts.filter((_, j) => j !== i));
    // The next one along opens in its place, or the one before it, at the end.
    setIndex(Math.min(index, posts.length - 2));
  };

  return (
    <View style={{ flex: 1, backgroundColor: colors.board }}>
      <SheetToolbar
        title={posts.length > 1 ? `New Photo (${index + 1} of ${posts.length})` : 'New Photo'}
        doneLabel={posts.length > 1 ? `Post ${posts.length}` : 'Post'}
        canDone
        onCancel={onClose}
        onDone={post}
      />
      <View style={{ height: THUMB + 36 }}>
        {/* The tiles already there aren't animated in as the sheet opens. */}
        <LayoutAnimationConfig skipEntering>
          <ScrollView
            ref={strip}
            horizontal
            showsHorizontalScrollIndicator={false}
            keyboardShouldPersistTaps="handled"
            contentContainerStyle={{
              paddingHorizontal: 20,
              paddingVertical: 10,
              alignItems: 'center',
              justifyContent: 'center',
              flexGrow: 1,
            }}
          >
            {posts.map((p, i) => {
              const photos = live[p.key] ?? photosOf(p.draft);
              const open = i === index;
              // A stack: the first photo in front, up to two more peeking out behind it, up and to the right.
              const layers = Math.min(photos.length, 3);
              const poses = STACK_POSES[p.key % STACK_POSES.length];
              // Room for the photos' turns when there are several.
              const width = THUMB + (layers > 1 ? 32 : 8);
            const height = THUMB + (layers > 1 ? 16 : 8);
              return (
                <View
                  key={p.key}
                  onLayout={(e) => void (groupX.current[i] = e.nativeEvent.layout.x)}
                  style={{ width, height, marginHorizontal: 4 }}
                >
                  <Pressable
                    onPress={() => {
                      Keyboard.dismiss();
                      go(i, false);
                    }}
                    accessibilityRole="button"
                    accessibilityLabel={`Post ${i + 1}${photos.length > 1 ? `, ${photos.length} photos` : ''}`}
                    accessibilityState={{ selected: open }}
                    style={{ flex: 1, opacity: open ? 1 : 0.6 }}
                  >
                    {/* Back to front, so the first photo is on top. */}
                    {photos.slice(0, layers).map((photo, k) => (
                      <StackLayer key={k} photo={photo} pose={layers === 1 ? { r: 0, x: 0, y: 0 } : poses[k]} front={k === 0} open={open} depth={layers - k} />
                    ))}
                    {photos.length > 3 ? (
                      <View
                        style={{
                          position: 'absolute',
                          left: 0,
                          bottom: 0,
                          zIndex: 9,
                          minWidth: 18,
                          height: 18,
                          borderRadius: 9,
                          paddingHorizontal: 4,
                          alignItems: 'center',
                          justifyContent: 'center',
                          backgroundColor: colors.board,
                        }}
                      >
                        <Text style={[type.caption2, { color: colors.onBoard }]}>
                          {photos.length}
                        </Text>
                      </View>
                    ) : null}
                  </Pressable>
                  {/* Another post's tile can be added to the open one. */}
                  {open ? null : <AddBadge onPress={() => addToOpen(i)} label={`Add post ${i + 1} to the open post`} />}
                </View>
              );
            })}
          </ScrollView>
        </LayoutAnimationConfig>
      </View>
      <View style={{ flex: 1 }} onLayout={(e) => setHeight(e.nativeEvent.layout.height)}>
        {height > 0 ? (
          <ScrollView
            ref={pager}
            horizontal
            pagingEnabled
            showsHorizontalScrollIndicator={false}
            keyboardShouldPersistTaps="handled"
            onMomentumScrollEnd={(e) => {
              const i = Math.min(posts.length - 1, Math.max(0, Math.round(e.nativeEvent.contentOffset.x / width)));
              if (i !== index) {
                setIndex(i);
                strip.current?.scrollTo({
                  x: Math.max(0, (groupX.current[i] ?? 0) - 20),
                  animated: true,
                });
              }
            }}
          >
            {posts.map((p, i) => (
              <View key={p.key} style={{ width, height }}>
                <Sheet
                  embedded
                  ref={(s) => void (sheets.current[i] = s)}
                  draft={p.draft}
                  startPhoto={p.showPhoto}
                  onPost={() => {}}
                  onClose={onClose}
                  onSplitOff={splitOff}
                  // The last post left can't be taken out: cancelling does that.
                  onRemove={posts.length > 1 ? () => remove(i) : undefined}
                  onPhotos={(photos) => setLive((now) => ({ ...now, [p.key]: photos }))}
                />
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
  onSplitOff,
  onRemove,
  onPhotos,
  startPhoto,
  ref,
}: {
  draft: Draft;
  onPost: (draft: ReadyDraft) => void;
  onClose: () => void;
  /** One of a batch's pages: no toolbar of its own, and it hands over its draft when asked (`ref`). */
  embedded?: boolean;
  /** In a batch: gets a photo that's been taken out, to make a post of its own. */
  onSplitOff?: (photo: Photo) => void;
  /** In a batch: takes this post out of it altogether (its one photo's x). */
  onRemove?: () => void;
  /** In a batch: told the photos each time they change, so the strip can show them. */
  onPhotos?: (photos: Photo[]) => void;
  /** Which photo to open on, when it's one that's just been added. */
  startPhoto?: number;
  ref?: Ref<SheetHandle>;
}) {
  const { colors, space, type } = useTheme();
  const insets = useSafeAreaInsets();
  const screen = useWindowDimensions();
  const width = screen.width;
  const [text, setText] = useState(textOfDraft(draft.content));
  // Location's field is hidden for now; a post that already has one keeps it.
  const [location] = useState(draft.content.kind === 'photo' ? (draft.content.location ?? '') : '');
  // The post's song: a song post's own (added here, for a new one), or the one added to photos or a note.
  const [song, setSong] = useState<SongInfo | undefined>(draft.content.song);
  const [photos, setPhotosState] = useState<Photo[]>(draft.content.kind === 'photo' ? draft.content.photos : []);
  // Which photo the carousel is showing, when it's asked to show one (the ones just added).
  const [show, setShow] = useState<ShowPage>({ page: startPhoto ?? 0, n: 0 });
  const setPhotos = (next: Photo[]) => {
    // The photos, and what's below them, ease to their new places rather than jumping.
    LayoutAnimation.configureNext(LAYOUT_SPRING);
    setPhotosState(next);
    onPhotos?.(next);
  };
  const isNote = draft.content.kind === 'note';
  const isSong = draft.content.kind === 'song';
  const canPost = isNote ? text.trim().length > 0 : !isSong || !!song;
  const editing = draft.id !== undefined;
  // The post's date: what it was (or now, for a new post), and whether it's been changed. Only a changed date is saved.
  const [shownDate, setShownDate] = useState(() => draft.createdAt ?? Date.now());
  // When the sheet opened, to tell whether the date shown is today's.
  const [opened] = useState(() => Date.now());
  const [dateChanged, setDateChanged] = useState(false);
  // The collections a new post goes in.
  const [collections, setCollections] = useState<CollectionChoice>(draft.collections ?? NO_COLLECTIONS);
  const date = dateChanged ? shownDate : draft.content.date;
  // When the earliest of the photos was taken, if they say.
  const takenTimes = photos.flatMap((p) => (p.takenAt === undefined ? [] : [p.takenAt]));
  const taken = takenTimes.length > 0 ? Math.min(...takenTimes) : undefined;
  // The date (the photo's, when it says, to start with), and a link under it that switches between the photo's date and time
  // and now: whichever isn't what's shown. Without a photo date, the link only shows once the date's been moved off today.
  const sameDay = (a: number, b: number) => new Date(a).toDateString() === new Date(b).toDateString();
  const shortcut =
    taken !== undefined
      ? shownDate === taken
        ? { label: "Use today's date/time", to: () => opened }
        : { label: 'Use date/time of photo', to: () => taken }
      : !sameDay(shownDate, opened)
        ? { label: "Use today's date/time", to: () => opened }
        : null;
  const setDate = (d: number) => {
    setShownDate(d);
    setDateChanged(true);
  };
  useImperativeHandle(ref, () => ({
    build: () => ({
      ...draft,
      content: withTyped(draft.content, text, location, song, photos, date),
      collections,
    }),
  }));
  // The song as it'll look, without what's being typed below. (Photos have their own layout.)
  const dateField = (
    <View style={{ marginTop: space[3], gap: space[5] }}>
      {/* A new post can go straight into collections; an existing one's are changed from its menu. */}
      {editing ? null : <CollectionField value={collections} onChange={setCollections} />}
      <View style={{ gap: space[2] }}>
        <DateField value={shownDate} onChange={setDate} />
        {shortcut ? (
          <Pressable onPress={() => setDate(shortcut.to())} accessibilityRole="button" hitSlop={TEXT_HIT_SLOP} style={({ pressed }) => ({ alignSelf: 'flex-start', opacity: pressed ? PRESSED_OPACITY : 1 })}>
            {/* The system font, as the date above it (the app's Text would bring its own). */}
            <RNText style={[type.sheetBody, { color: colors.onBoardSelected }]}>{shortcut.label}</RNText>
          </Pressable>
        ) : null}
      </View>
    </View>
  );
  // A song post's song can be taken off again, to add another in its place: from its x, or by holding it.
  const askToRemoveSong = () => {
    void Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium);
    showActionSheet({
      actions: [{ label: 'Remove Song', systemImage: 'trash', materialIcon: 'delete', destructive: true, onPress: () => setSong(undefined) }],
    });
  };
  // The photos' preview is smaller than in the feed, to leave room for the rows below it.
  const previewWidth = Math.round((width - PHOTO_SHEET_PAD * 2) * PREVIEW_SCALE);

  // In a batch, a photo can leave the stack for a post of its own, or be removed altogether.
  const askWhatToDo = (i: number) =>
    Alert.alert(`Photo ${i + 1}`, undefined, [
      {
        text: 'Separate from post',
        onPress: () => {
          setPhotos(photos.filter((_, j) => j !== i));
          onSplitOff?.(photos[i]);
        },
      },
      { text: 'Remove photo', style: 'destructive', onPress: () => setPhotos(photos.filter((_, j) => j !== i)) },
      { text: 'Cancel', style: 'cancel' },
    ]);

  // The system picker can't open with these already selected, so what's picked is added after them rather than replacing them.
  async function addPhotos() {
    const room = MAX_PHOTOS - photos.length;
    if (room <= 0) {
      Alert.alert(`A post holds up to ${MAX_PHOTOS} photos`, 'Remove one to add another.');
      return;
    }
    try {
      const picked = await pickPhotos(room);
      if (picked.length > 0) {
        setPhotos([...photos, ...picked].slice(0, MAX_PHOTOS));
        setShow((now) => ({ page: photos.length, n: now.n + 1 }));
      }
    } catch (e) {
      Alert.alert("Couldn't add the photo", e instanceof Error ? e.message : String(e));
    }
  }

  return (
    <View
      style={{
        flex: 1,
        backgroundColor: embedded ? 'transparent' : colors.board,
      }}
    >
      {embedded ? null : (
        <SheetToolbar
          title={editing ? EDIT_TITLES[draft.content.kind] : NEW_TITLES[draft.content.kind]}
          doneLabel={editing ? 'Save' : 'Post'}
          canDone={canPost}
          onCancel={onClose}
          onDone={() =>
            onPost({
              ...draft,
              content: withTyped(draft.content, text, location, song, photos, date),
              collections,
            })
          }
        />
      )}

      {draft.content.kind === 'photo' ? (
        <ScrollView
          // Keeps what's being typed above the keyboard.
          automaticallyAdjustKeyboardInsets
          keyboardShouldPersistTaps="handled"
          // From Figma (130:123): a smaller preview, then the caption and a row each for the song and location.
          contentContainerStyle={{
            paddingHorizontal: PHOTO_SHEET_PAD,
            paddingTop: space[6],
            paddingBottom: insets.bottom + PAD,
          }}
        >
          <View style={{ alignSelf: 'center' }}>
            <Photos
              photos={photos}
              showPage={show}
              width={previewWidth}
              // A photo post keeps at least one; in a batch, the x on a post's only photo takes the post out.
              overlay={
                photos.length > 1 || onRemove
                  ? (i) => (
                      <View style={{ position: 'absolute', top: 8, right: 8 }}>
                        <GlassButton
                          ios="xmark"
                          material="close"
                          size="small"
                          onPress={() =>
                            photos.length === 1
                              ? onRemove?.()
                              : onSplitOff
                                ? askWhatToDo(i)
                                : setPhotos(photos.filter((_, j) => j !== i))
                          }
                          accessibilityLabel={`Remove photo ${i + 1}`}
                        />
                      </View>
                    )
                  : undefined
              }
            />
            {/* In the photo's bottom-right corner (above the dots, when there are several). */}
            <View
              style={{
                position: 'absolute',
                right: 8,
                top: photosHeight(photos, previewWidth) - BUTTON_SIZE.regular - 8,
              }}
            >
              <GlassButton
                ios="plus"
                material="add"
                onPress={() => void addPhotos()}
                accessibilityLabel="Add photos"
              />
            </View>
            {/* The song, centered under the photos: the one added, or what's playing and a paste button to add one. */}
            <View style={{ marginTop: space[3], width: previewWidth }}>
              <PhotoSongField song={song} onChange={setSong} />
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
            style={[
              type.composerLabel,
              {
                color: colors.onBoard,
                padding: 0,
                marginTop: 20,
                minHeight: 44,
                textAlignVertical: 'top',
              },
              noOutline,
            ]}
          />
          {dateField}
        </ScrollView>
      ) : (
        <ScrollView
          // Keeps what's being typed above the keyboard.
          automaticallyAdjustKeyboardInsets
          keyboardShouldPersistTaps="handled"
          // The same side margins as the feed, so the preview is the size it will be.
          contentContainerStyle={{
            paddingHorizontal: FEED_PAD,
            paddingTop: PAD,
            paddingBottom: insets.bottom + PAD,
            gap: space[5],
          }}
        >
          {/* A song post's song as it'll look in the feed, once it's added; until then, what's playing and a paste button to add one. */}
          {isSong && song ? (
            <View>
              <SongCard song={song} onLongPress={askToRemoveSong} />
              {/* In the cover's top-right corner (the card's 6pt padding, then the same 8pt in as a photo's x). */}
              <View style={{ position: 'absolute', top: 6 + 8, right: 6 + 8 }}>
                <GlassButton ios="xmark" material="close" size="small" onPress={() => setSong(undefined)} accessibilityLabel="Remove song" />
              </View>
            </View>
          ) : null}
          {isSong && !song ? <PhotoSongField song={undefined} onChange={setSong} /> : null}
          {/* A note can have a song too, above its words as in the feed. */}
          {isNote ? <PhotoSongField song={song} onChange={setSong} /> : null}
          <TextInput
            value={text}
            onChangeText={setText}
            // On a new note, straight to writing; otherwise wait to be asked, so the keyboard doesn't cover the song being added.
            autoFocus={isNote && !editing}
            multiline
            scrollEnabled={false}
            keyboardAppearance="dark"
            placeholder={isNote ? 'What’s on your mind?' : 'Add a note…'}
            placeholderTextColor={colors.onBoardMuted}
            // A note is written in the type it's shown in.
            style={[
              isNote ? type.postCaption : type.sheetBody,
              {
                color: colors.onBoard,
                padding: 0,
                minHeight: isNote ? 160 : 60,
                textAlignVertical: 'top',
              },
              noOutline,
            ]}
          />
          {dateField}
        </ScrollView>
      )}
    </View>
  );
}
