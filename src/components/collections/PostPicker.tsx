import { Image } from 'expo-image';
import { useCallback, useMemo, useRef, useState } from 'react';
import { FlatList, Modal, Pressable, StyleSheet, Text as RNText, useWindowDimensions, View, type ListViewToken } from 'react-native';
import { GestureHandlerRootView } from 'react-native-gesture-handler';
import { useSharedValue } from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { FEED_PAD } from '@/components/BoardHeader';
import { ScrollBar } from '@/components/ScrollBar';
import { byDay, parseDayKey, type Day } from '@/posts/days';
import { setCollectionPosts } from '@/posts/posts';
import type { SongInfo } from '@/posts/song';
import { textOf, type Collection, type Photo, type Post } from '@/posts/types';
import { useTheme } from '@/theme/useTheme';

import { Icon } from '../feed/Icon';
import { COVER_RADIUS, photoUri, timeOf } from '../feed/PostView';
import { SheetToolbar } from '../feed/SheetToolbar';

/** Room between the two columns, and between cards in a column. */
const COL_GAP = 10;
/** The tick's size, and how far in from a card's corner it sits. */
const TICK = 22;
const TICK_INSET = 8;
/** The circle's ring, as iOS draws it. */
const TICK_RING = 1.5;
/** Photos are no taller than 4:5 or wider than 1.91:1 here, as in the feed. */
const TALLEST = 4 / 5;
const WIDEST = 1.91;
/** Lines of words shown under a photo or song, and in a note. */
const CAPTION_LINES = 2;
const NOTE_LINES = 8;
/** Padding inside song and note cards. */
const CARD_PAD = 6;
const NOTE_PAD = 12;
/** A line of caption text (type.postCaption), and roughly how wide a letter of it is, for guessing a card's height. */
const LINE = 16;
const LETTER = 6.2;
/** What the posts can be narrowed to. A song counts whether it's posted on its own or added to photos or a note. */
type Filter = 'photo' | 'song' | 'note';
const FILTERS: { filter: Filter; label: string }[] = [
  { filter: 'photo', label: 'Photos' },
  { filter: 'song', label: 'Songs' },
  { filter: 'note', label: 'Notes' },
];
const matches = (p: Post, f: Filter) => (f === 'song' ? p.kind === 'song' || p.song !== undefined : p.kind === f);

/** Room between days, and under a day's date. */
const DAY_GAP = 28;
const DATE_GAP = 12;

/**
 * A sheet of every post, newest first, for choosing what's in a collection: each day under its date, its posts as cards in
 * two columns (photos at their own shape, songs with their cover, notes as their words), narrowed to photos, songs or notes
 * by the filters at the top. The ones in the collection start ticked; tap a card to tick or untick it, then Done to save them.
 */
export function PostPicker({ collection, posts, visible, onClose }: { collection: Collection; posts: Post[]; visible: boolean; onClose: () => void }) {
  return (
    <Modal visible={visible} animationType="slide" presentationStyle="pageSheet" onRequestClose={onClose}>
      {/* Started afresh each time it opens, from what's in the collection then. */}
      {/* Gestures (the scroll bar's) need a root of their own inside a modal on Android. */}
      <GestureHandlerRootView style={{ flex: 1 }}>{visible ? <Sheet collection={collection} posts={posts} onClose={onClose} /> : null}</GestureHandlerRootView>
    </Modal>
  );
}

function Sheet({ collection, posts, onClose }: { collection: Collection; posts: Post[]; onClose: () => void }) {
  const { colors, type } = useTheme();
  const insets = useSafeAreaInsets();
  const { width } = useWindowDimensions();
  // None chosen shows everything; several show any post that's one of them.
  const [filters, setFilters] = useState<Set<Filter>>(() => new Set());
  const days = useMemo(() => byDay(filters.size === 0 ? posts : posts.filter((p) => [...filters].some((f) => matches(p, f)))), [posts, filters]);
  const toggleFilter = (f: Filter) =>
    setFilters((s) => {
      const next = new Set(s);
      if (next.has(f)) next.delete(f);
      else next.add(f);
      return next;
    });
  const [ticked, setTicked] = useState(() => new Set(collection.postIds));
  const toggle = (id: string) =>
    setTicked((t) => {
      const next = new Set(t);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  // Posts it held that have since been deleted aren't shown, so they're dropped here too.
  const count = posts.filter((p) => ticked.has(p.id)).length;
  const colWidth = (width - FEED_PAD * 2 - COL_GAP) / 2;

  // For the scroll bar: how far down the list is, how tall it and its contents are, and the day at the top, for its label.
  const list = useRef<FlatList<Day>>(null);
  const scrollY = useSharedValue(0);
  const [viewHeight, setViewHeight] = useState(0);
  const [contentHeight, setContentHeight] = useState(0);
  const [topDay, setTopDay] = useState<string | null>(null);
  // FlatList doesn't allow this to change, so it depends on nothing.
  const onViewable = useCallback(({ viewableItems }: { viewableItems: ListViewToken[] }) => {
    const first = viewableItems.find((v) => v.isViewable)?.item as Day | undefined;
    if (first) setTopDay(first.day);
  }, []);
  const labelDay = parseDayKey(topDay ?? days[0]?.day ?? '1970-01-01');

  return (
    <View style={{ flex: 1, backgroundColor: colors.board }}>
      <SheetToolbar
        title={count === 0 ? 'Add Posts' : `${count} Selected`}
        doneLabel="Done"
        canDone
        onCancel={onClose}
        onDone={() => {
          onClose();
          void setCollectionPosts(
            collection.id,
            // In the order they were posted, oldest first, for any new ones.
            [...posts].reverse().filter((p) => ticked.has(p.id)).map((p) => p.id),
          );
        }}
      />
      <View style={{ flexDirection: 'row', gap: 8, paddingHorizontal: FEED_PAD, paddingTop: 12, paddingBottom: 14 }}>
        {FILTERS.map((f) => (
          <FilterChip key={f.filter} {...f} on={filters.has(f.filter)} onPress={() => toggleFilter(f.filter)} />
        ))}
      </View>
      <View style={{ flex: 1 }} onLayout={(e) => setViewHeight(e.nativeEvent.layout.height)}>
      <FlatList
        ref={list}
        data={days}
        keyExtractor={(d) => d.day}
        // Its own scroll bar, which can be dragged, takes the place of the usual one.
        showsVerticalScrollIndicator={false}
        onScroll={(e) => scrollY.set(e.nativeEvent.contentOffset.y)}
        scrollEventThrottle={16}
        onContentSizeChange={(_, h) => setContentHeight(h)}
        onViewableItemsChanged={onViewable}
        viewabilityConfig={{ itemVisiblePercentThreshold: 10 }}
        contentContainerStyle={{ gap: DAY_GAP, paddingTop: 8, paddingHorizontal: FEED_PAD, paddingBottom: insets.bottom + 24 }}
        // Photo posts are heavy, so only a few screens' worth are kept drawn.
        initialNumToRender={6}
        windowSize={5}
        ListEmptyComponent={
          <RNText style={[type.postCaption, { color: colors.onBoardMuted, textAlign: 'center', paddingTop: 40 }]}>
            {posts.length === 0 ? 'Nothing posted yet.' : 'No posts like that yet.'}
          </RNText>
        }
        renderItem={({ item }) => <DaySection day={item} ticked={ticked} onToggle={toggle} colWidth={colWidth} />}
      />
      <ScrollBar
        scrollY={scrollY}
        contentHeight={contentHeight}
        viewHeight={viewHeight}
        scrollTo={(offset) => list.current?.scrollToOffset({ offset, animated: false })}
        label={labelDay.toLocaleDateString(undefined, { month: 'short', day: 'numeric', year: labelDay.getFullYear() === new Date().getFullYear() ? undefined : 'numeric' })}
        top={8}
        bottom={insets.bottom + 8}
      />
      </View>
    </View>
  );
}

/** A filter's pill: filled in while it's on. */
function FilterChip({ label, on, onPress }: { label: string; on: boolean; onPress: () => void }) {
  const { colors, type } = useTheme();
  return (
    <Pressable
      onPress={onPress}
      accessibilityRole="checkbox"
      accessibilityState={{ checked: on }}
      accessibilityLabel={`Show ${label.toLowerCase()}`}
      style={({ pressed }) => ({
        justifyContent: 'center',
        height: 32,
        paddingHorizontal: 12,
        borderRadius: 16,
        borderCurve: 'continuous',
        backgroundColor: on ? colors.onBoard : colors.widgetFill,
        opacity: pressed ? 0.7 : 1,
      })}
    >
      <RNText style={[type.widgetText, { color: on ? colors.board : colors.onBoard }]}>{label}</RNText>
    </Pressable>
  );
}

/** Roughly how many lines `text` takes across `width`, at most `max`. */
const linesOf = (text: string, width: number, max: number) =>
  text ? Math.min(max, text.split('\n').reduce((n, l) => n + Math.max(1, Math.ceil((l.length * LETTER) / width)), 0)) : 0;
const aspectOf = (p: Photo) => Math.min(Math.max(p.width / p.height, TALLEST), WIDEST);

/** About how tall a post's card is, to share a day's posts between the columns evenly. */
function heightOf(p: Post, w: number): number {
  const text = textOf(p);
  const songLine = p.kind !== 'song' && p.song ? 22 : 0;
  if (p.kind === 'photo') return w / aspectOf(p.photos[0]) + songLine + (text ? 6 + linesOf(text, w, CAPTION_LINES) * LINE : 0);
  if (p.kind === 'song') return w + 40 + (text ? 6 + linesOf(text, w, CAPTION_LINES) * LINE : 0);
  return NOTE_PAD * 2 + songLine + linesOf(text, w - NOTE_PAD * 2, NOTE_LINES) * LINE;
}

/** A day's posts in two columns, newest first, each going under whichever column is shorter so far. */
function columnsOf(posts: Post[], w: number): [Post[], Post[]] {
  const cols: [Post[], Post[]] = [[], []];
  const heights = [0, 0];
  for (const p of posts) {
    const i = heights[0] <= heights[1] ? 0 : 1;
    cols[i].push(p);
    heights[i] += heightOf(p, w) + COL_GAP;
  }
  return cols;
}

/** One day: its date, as at the top of the feed, then its posts in two columns. */
function DaySection({ day, ticked, onToggle, colWidth }: { day: Day; ticked: Set<string>; onToggle: (id: string) => void; colWidth: number }) {
  const { colors, type } = useTheme();
  const date = parseDayKey(day.day);
  const thisYear = date.getFullYear() === new Date().getFullYear();
  const cols = useMemo(() => columnsOf(day.posts, colWidth), [day.posts, colWidth]);
  return (
    <View style={{ gap: DATE_GAP }}>
      <RNText accessibilityRole="header">
        <RNText style={[type.boardDate, { color: colors.onBoardMuted }]}>{date.toLocaleDateString(undefined, { weekday: 'short' })} </RNText>
        <RNText style={[type.boardDateStrong, { color: colors.onBoard }]}>
          {date.toLocaleDateString(undefined, thisYear ? { month: 'short', day: 'numeric' } : { month: 'short', day: 'numeric', year: 'numeric' })}
        </RNText>
      </RNText>
      <View style={{ flexDirection: 'row', gap: COL_GAP, alignItems: 'flex-start' }}>
        {cols.map((col, i) => (
          <View key={i} style={{ width: colWidth, gap: COL_GAP }}>
            {col.map((p) => (
              <Card key={p.id} post={p} on={ticked.has(p.id)} onPress={() => onToggle(p.id)} width={colWidth} />
            ))}
          </View>
        ))}
      </View>
    </View>
  );
}

/** A post's card: its photo, song or words, ringed and ticked once it's chosen, with any caption underneath. */
function Card({ post, on, onPress, width }: { post: Post; on: boolean; onPress: () => void; width: number }) {
  const { colors, shadow, type } = useTheme();
  const text = textOf(post);
  const kind = post.kind === 'photo' ? `${post.photos.length === 1 ? 'Photo' : `${post.photos.length} photos`}` : post.kind === 'song' ? `Song, ${post.song.title}` : 'Note';
  const when = new Date(post.createdAt).toLocaleDateString(undefined, { month: 'long', day: 'numeric' });
  // A note's words are on the card itself; a photo's or song's go under it.
  const caption = post.kind !== 'note' && text;
  return (
    <Pressable
      onPress={onPress}
      accessibilityRole="checkbox"
      accessibilityState={{ checked: on }}
      accessibilityLabel={`${kind}, ${when}, ${timeOf(post.createdAt)}`}
      style={({ pressed }) => ({ gap: 6, opacity: pressed ? 0.7 : 1 })}
    >
      {post.kind === 'photo' && post.song ? <SongLine song={post.song} /> : null}
      <View>
        <Media post={post} width={width} />
        <View
          pointerEvents="none"
          style={[StyleSheet.absoluteFill, { borderRadius: COVER_RADIUS, borderCurve: 'continuous', borderWidth: on ? 2 : 0, borderColor: colors.onBoard }]}
        />
        {/* As iOS draws it: a white ring, clear until chosen, then filled blue with a white tick. */}
        <View
          pointerEvents="none"
          style={{
            position: 'absolute',
            top: TICK_INSET,
            right: TICK_INSET,
            width: TICK,
            height: TICK,
            borderRadius: TICK / 2,
            borderWidth: TICK_RING,
            borderColor: colors.onBoard,
            backgroundColor: on ? colors.onBoardSelected : colors.boardScrim,
            alignItems: 'center',
            justifyContent: 'center',
            boxShadow: shadow.low,
          }}
        >
          {on ? <Icon ios="checkmark" material="check" size={11} weight="bold" color={colors.onBoard} /> : null}
        </View>
      </View>
      {caption ? (
        <RNText numberOfLines={CAPTION_LINES} style={[type.postCaption, { color: colors.onBoard, paddingHorizontal: 2 }]}>
          {caption}
        </RNText>
      ) : null}
    </Pressable>
  );
}

/** What's on a card: the first photo at its shape (with how many there are), a song's cover and name, or a note's words. */
function Media({ post, width }: { post: Post; width: number }) {
  const { colors, type } = useTheme();
  const card = { borderRadius: COVER_RADIUS, borderCurve: 'continuous' as const, overflow: 'hidden' as const, backgroundColor: colors.widgetFill };
  if (post.kind === 'photo') {
    const first = post.photos[0];
    return (
      <View style={[card, { width, height: width / aspectOf(first) }]}>
        <Image source={{ uri: photoUri(first) }} contentFit="cover" style={StyleSheet.absoluteFill} transition={150} />
        {post.photos.length > 1 ? (
          <View
            style={{
              position: 'absolute',
              left: TICK_INSET,
              bottom: TICK_INSET,
              flexDirection: 'row',
              alignItems: 'center',
              gap: 4,
              paddingHorizontal: 7,
              height: 20,
              borderRadius: 10,
              backgroundColor: colors.boardScrim,
            }}
          >
            <Icon ios="square.on.square" material="filter_none" size={10} color={colors.onBoard} />
            <RNText style={[type.widgetCaption, { color: colors.onBoard }]}>{post.photos.length}</RNText>
          </View>
        ) : null}
      </View>
    );
  }
  if (post.kind === 'song') {
    const { song } = post;
    return (
      <View style={[card, { width, padding: CARD_PAD, gap: 8 }]}>
        <View style={{ width: '100%', aspectRatio: 1, borderRadius: COVER_RADIUS - CARD_PAD, borderCurve: 'continuous', overflow: 'hidden', backgroundColor: colors.widgetFill }}>
          {song.artworkUrl ? <Image source={{ uri: song.artworkUrl }} contentFit="cover" style={StyleSheet.absoluteFill} transition={150} /> : null}
        </View>
        <View style={{ gap: 2, paddingHorizontal: 4, paddingBottom: 4 }}>
          <RNText numberOfLines={1} style={[type.widgetText, { color: colors.onBoard }]}>
            {song.title}
          </RNText>
          {song.artist ? (
            <RNText numberOfLines={1} style={[type.widgetCaption, { color: colors.onBoardMuted }]}>
              {song.artist}
            </RNText>
          ) : null}
        </View>
      </View>
    );
  }
  return (
    <View style={[card, { width, padding: NOTE_PAD, paddingRight: NOTE_PAD + TICK, gap: 8 }]}>
      {post.song ? <SongLine song={post.song} /> : null}
      <RNText numberOfLines={NOTE_LINES} style={[type.postCaption, { color: colors.onBoardMuted }]}>
        {post.text}
      </RNText>
    </View>
  );
}

/** The song with some photos or a note: a tiny cover, then its title and artist on one line, as in the feed. */
function SongLine({ song }: { song: SongInfo }) {
  const { colors, type } = useTheme();
  return (
    <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
      {song.artworkUrl ? (
        <Image source={{ uri: song.artworkUrl }} contentFit="cover" style={{ width: 14, height: 14, borderRadius: 3, backgroundColor: colors.widgetFill }} transition={150} />
      ) : (
        <Icon ios="music.note" material="music_note" size={12} color={colors.onBoardMuted} />
      )}
      <RNText numberOfLines={1} style={[type.postTime, { flexShrink: 1, color: colors.onBoard }]}>
        {[song.title, song.artist].filter(Boolean).join(' · ')}
      </RNText>
    </View>
  );
}
