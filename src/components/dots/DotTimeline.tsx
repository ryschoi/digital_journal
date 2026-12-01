import * as Haptics from 'expo-haptics';
import { Image } from 'expo-image';
import { memo, useMemo, useState } from 'react';
import { ScrollView, Text as RNText, useWindowDimensions, View } from 'react-native';
import { GestureDetector, useSimultaneousGestures, usePanGesture, useTapGesture } from 'react-native-gesture-handler';
import Animated, {
  Extrapolation,
  interpolate,
  runOnJS,
  scrollTo,
  useAnimatedRef,
  useAnimatedScrollHandler,
  useAnimatedStyle,
  useSharedValue,
  withDelay,
  withTiming,
  type SharedValue,
} from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { BOTTOM_SPACE, useHeaderHeight } from '@/components/BoardHeader';
import { dateOf } from '@/components/calendar/Scrubber';
import { CHIP_HEIGHT, Chip, songLabel } from '@/components/feed/SongChip';
import { photoUri } from '@/components/feed/PostView';
import { usePagerGesture } from '@/components/home/pager';
import { byDay, type Day } from '@/posts/days';
import { textOf, type Post } from '@/posts/types';
import { useTheme } from '@/theme/useTheme';

const DOT = 5;
/** The room between one dot (a day) and the next. */
const DOT_GAP = 8;
/** A month's dash: how long and thick, and the room to its left for the month's name. */
const DASH_WIDTH = 16;
const DASH_THICK = 2;
const MONTH_GAP = 4;
/** How tall a month's row (its dash and name) is. */
const MONTH_ROW = 6;
/** A month's name is this tall (more than its row, so it's given a box of its own). */
const NAME_HEIGHT = 16;
/** The timeline down the right: how wide the strip that can be touched is, and the room right of its dots. */
const GUTTER = 44;
/** The months' names show while the timeline's being used, and go this long after. */
const NAMES_IN = 120;
const NAMES_LINGER_MS = 700;
const NAMES_OUT = 250;
const EDGE = 10;
/** How far the posts and the timeline start below the header. */
const TOP_ROOM = 28;
/** The dot for where the list's scrolled to is this much bigger. */
const NOW_SCALE = 1.9;
/** How much of the board's white the dots are: a light gray. */
const DOT_OPACITY = 0.7;

/** The posts, on the left: the room left of them, between a day's two columns, between its rows, and below each day. */
const LEFT = 20;
const COLUMN_GAP = 14;
/** The space between a day's song chips. */
const CHIP_GAP = 6;
const ROW_GAP = 14;
const DAY_GAP = 40;
/** A day's date above its posts, and the room under it. */
const DATE_HEIGHT = 18;
const DATE_GAP = 10;
/** The tallest a photo is shown. Notes take their own rows, as many lines of them as show, and about as many characters to a line. */
const PHOTO_MAX = 220;
const NOTE_LINES = 6;
const NOTE_LINE_HEIGHT = 20;
const NOTE_PER_LINE = 30;

type Item = { kind: 'month'; key: string; label: string } | { kind: 'dot'; key: string; day: number };

/** A row of a day's posts: a row of song chips, photos one or two across, or a note on its own. */
type Row = { posts: Post[]; height: number; wide: boolean; chips?: boolean };
type Section = { day: Day; rows: Row[]; height: number; top: number };

const noteLines = (text: string) => Math.min(NOTE_LINES, text.split('\n').reduce((n, l) => n + Math.max(1, Math.ceil(l.length / NOTE_PER_LINE)), 0));
const noteHeight = (post: Post) => noteLines(textOf(post).trim()) * NOTE_LINE_HEIGHT;

/**
 * How tall a post is in its cell, from its own data, so how tall everything is (and so where each day is) is known without
 * drawing any of it: a photo at its own shape, up to PHOTO_MAX, a song's chip, a note's lines.
 */
function heightOf(post: Post, cell: number) {
  if (post.kind === 'photo') {
    const photo = post.photos[0];
    return Math.min(PHOTO_MAX, cell * (photo.height / photo.width));
  }
  return post.kind === 'song' ? CHIP_HEIGHT : noteHeight(post);
}

/** A day's posts in rows, newest first, in this order: its songs in a row of their own, then its photos two across, then its notes, a row each. */
function rowsOf(day: Day, cell: number): Row[] {
  const rows: Row[] = [];
  const songs = day.posts.filter((p) => p.kind === 'song');
  if (songs.length) rows.push({ posts: songs, height: CHIP_HEIGHT, wide: true, chips: true });
  const others = day.posts.filter((p) => p.kind !== 'song' && p.kind !== 'note');
  for (let i = 0; i < others.length; i += 2) {
    const pair = others.slice(i, i + 2);
    rows.push({ posts: pair, height: Math.max(...pair.map((p) => heightOf(p, cell))), wide: false });
  }
  for (const p of day.posts) if (p.kind === 'note') rows.push({ posts: [p], height: noteHeight(p), wide: true });
  return rows;
}

/** One post, in the width it's given. A photo post shows its first photo. */
function Cell({ post, width }: { post: Post; width: number }) {
  const { colors, type } = useTheme();
  const photo = post.kind === 'photo' ? post.photos[0] : undefined;
  if (photo) return <Image source={{ uri: photoUri(photo) }} contentFit="cover" style={{ width, height: heightOf(post, width) }} />;
  if (post.kind === 'song')
    return (
      <View style={{ alignItems: 'flex-start' }}>
        <Chip song={post.song} label={post.song.title} onPress={() => {}} accessibilityLabel={`Song: ${songLabel(post.song)}`} />
      </View>
    );
  // Its height is set, so where everything is stays what was worked out; its words are cut off after as many lines as it has room for.
  return (
    <View style={{ width, height: noteHeight(post), overflow: 'hidden' }}>
      <RNText numberOfLines={NOTE_LINES} style={[type.postCaption, { fontSize: 15, lineHeight: NOTE_LINE_HEIGHT, color: colors.onBoard }]}>
        {textOf(post).trim()}
      </RNText>
    </View>
  );
}

/** A day: its date, then its posts. */
const DaySection = memo(function DaySection({ section, cell, wide }: { section: Section; cell: number; wide: number }) {
  const { colors, type } = useTheme();
  return (
    <View style={{ height: section.height, paddingLeft: LEFT }}>
      <RNText style={[type.widgetCaption, { fontSize: 15, lineHeight: DATE_HEIGHT, height: DATE_HEIGHT, color: colors.onBoardMuted }]}>{dateOf(section.day.posts[0].createdAt)}</RNText>
      {section.rows.map((row, i) => (
        row.chips ? (
          <ScrollView key={i} horizontal showsHorizontalScrollIndicator={false} style={{ flexGrow: 0, marginTop: i === 0 ? DATE_GAP : ROW_GAP, height: row.height }} contentContainerStyle={{ gap: CHIP_GAP, paddingRight: LEFT }}>
            {row.posts.map((p) => (
              <Cell key={p.id} post={p} width={wide} />
            ))}
          </ScrollView>
        ) : (
          <View key={i} style={{ flexDirection: 'row', gap: COLUMN_GAP, marginTop: i === 0 ? DATE_GAP : ROW_GAP, height: row.height }}>
            {row.posts.map((p) => (
              <Cell key={p.id} post={p} width={row.wide ? wide : cell} />
            ))}
          </View>
        )
      ))}
    </View>
  );
});

/**
 * A day's dot: it grows as its day scrolls to the top, as far as the scroll's got to it, and shrinks back as it goes on to the
 * next (or comes back from the one before). `tops` is how far down the list each day is.
 */
function TimelineDot({ day, tops, scrollY, dot, gap }: { day: number; tops: number[]; scrollY: SharedValue<number>; dot: number; gap: number }) {
  const { colors } = useTheme();
  const style = useAnimatedStyle(() => {
    const at = tops[day];
    const y = scrollY.value;
    // How far between this day and the one either side of it the scroll is, as far as it is from this one.
    const span = y >= at ? (tops[day + 1] ?? at + 1) - at : at - (tops[day - 1] ?? at - 1);
    const near = Math.max(0, 1 - Math.abs(y - at) / Math.max(1, span));
    return { transform: [{ scale: 1 + (NOW_SCALE - 1) * near }] };
  });
  return (
    <Animated.View
      style={[
        style,
        {
          alignSelf: 'flex-end',
          // Centred on the dash.
          marginRight: EDGE + (DASH_WIDTH - dot) / 2,
          marginTop: gap,
          width: dot,
          height: dot,
          borderRadius: dot / 2,
          // The board's white, faded: a light gray.
          backgroundColor: colors.onBoard,
          opacity: DOT_OPACITY,
        },
      ]}
    />
  );
}

/** The dots, not drawn again as the list scrolls (each follows the scroll itself). */
const Dots = memo(function Dots({
  items,
  fit,
  dot,
  names,
  tops,
  scrollY,
}: {
  items: Item[];
  fit: number;
  dot: number;
  names: SharedValue<number>;
  tops: number[];
  scrollY: SharedValue<number>;
}) {
  const { colors, type } = useTheme();
  // The months are only ticks, until the timeline's used, when their names fade in beside them.
  const shown = useAnimatedStyle(() => ({ opacity: names.value }));
  return (
    <>
      {items.map((it, i) =>
        it.kind === 'month' ? (
          // The dash is centred on the dots' column, which runs down the right, with the month's name to its left.
          <View key={it.key} style={{ marginTop: i === 0 ? 0 : MONTH_GAP * fit, height: MONTH_ROW }}>
            <View style={{ position: 'absolute', right: EDGE, top: (MONTH_ROW - DASH_THICK) / 2, width: DASH_WIDTH, height: DASH_THICK, borderRadius: DASH_THICK / 2, backgroundColor: colors.onBoardMuted }} />
            {/* The name, in a box of its own as tall as its words (the row's shorter than they are), centred on the dash. */}
            <Animated.Text
              numberOfLines={1}
              style={[
                type.widgetCaption,
                shown,
                { position: 'absolute', right: EDGE + DASH_WIDTH + 8, top: (MONTH_ROW - NAME_HEIGHT) / 2, height: NAME_HEIGHT, lineHeight: NAME_HEIGHT, color: colors.onBoardMuted },
              ]}
            >
              {it.label}
            </Animated.Text>
          </View>
        ) : (
          <TimelineDot key={it.key} day={it.day} tops={tops} scrollY={scrollY} dot={dot} gap={DOT_GAP * fit} />
        ),
      )}
    </>
  );
});

/**
 * The first page: your posts, a day at a time (its date, then its posts), newest at the top, scrolled by swiping them, with a
 * timeline down the right as the scroll bar: a dot for each day, a dash at the start of each month (its name appears beside it while the timeline's used). The
 * timeline doesn't scroll: it all fits, the dots and their spaces shrinking if there are too many for the room. A day's dot
 * grows as its day scrolls to the top and shrinks as the next one does, so it's the dots themselves that swell, one after another; drag a finger down the
 * dots (or tap one) to scroll through the posts from there.
 */
export const DotTimeline = memo(function DotTimeline({ posts }: { posts: Post[] }) {
  const { width: screen } = useWindowDimensions();
  const insets = useSafeAreaInsets();
  const pager = usePagerGesture();
  // It starts below the header.
  const headerHeight = useHeaderHeight();
  const start = headerHeight + TOP_ROOM;

  // A dot for each day, newest first, with a month's dash above its newest day.
  const { items, days } = useMemo(() => {
    const out: Item[] = [];
    const days = byDay(posts);
    let month = '';
    days.forEach((d, i) => {
      const date = new Date(d.posts[0].createdAt);
      const m = `${date.getFullYear()}-${date.getMonth()}`;
      if (m !== month) {
        month = m;
        out.push({ kind: 'month', key: `m${m}`, label: date.toLocaleDateString(undefined, { month: 'short' }) });
      }
      out.push({ kind: 'dot', key: d.day, day: i });
    });
    return { items: out, days };
  }, [posts]);

  // How wide the posts are, and so how tall each day is, and how far down the list each is.
  const wide = screen - LEFT - GUTTER;
  const cell = (wide - COLUMN_GAP) / 2;
  const sections = useMemo(() => {
    const out: Section[] = [];
    let top = 0;
    for (const day of days) {
      const rows = rowsOf(day, cell);
      const height = DATE_HEIGHT + DATE_GAP + rows.reduce((n, r, i) => n + r.height + (i === 0 ? 0 : ROW_GAP), 0) + DAY_GAP;
      out.push({ day, rows, height, top });
      top += height;
    }
    return out;
  }, [days, cell]);
  const tops = useMemo(() => sections.map((s) => s.top), [sections]);

  // The room the page has, and the timeline's part of it, between the header and the bottom. If the dots don't fit as they'd be
  // laid out, they and the spaces between them shrink together until they do (never bigger than that).
  const [room, setRoom] = useState(0);
  const available = room - start - insets.bottom - BOTTOM_SPACE;
  const fit = useMemo(() => {
    let fixed = 0;
    let variable = 0;
    items.forEach((it, i) => {
      if (it.kind === 'month') {
        fixed += MONTH_ROW;
        variable += i === 0 ? 0 : MONTH_GAP;
      } else {
        variable += DOT + DOT_GAP;
      }
    });
    return available > 0 && variable > 0 ? Math.min(1, Math.max(0.02, (available - fixed) / variable)) : 1;
  }, [items, available]);
  const dot = Math.max(1.5, DOT * fit);
  // Where each day's dot's middle is, down the timeline (how far from the top of its room), and how far down the room the dots start.
  const { centres, offset } = useMemo(() => {
    const out: number[] = [];
    let y = 0;
    items.forEach((it, i) => {
      if (it.kind === 'month') {
        y += (i === 0 ? 0 : MONTH_GAP * fit) + MONTH_ROW;
        return;
      }
      y += DOT_GAP * fit;
      out.push(y + dot / 2);
      y += dot;
    });
    // Too short to fill the room, it sits in the middle of it, rather than at the top.
    const offset = Math.max(0, (available - y) / 2);
    return { centres: out.map((c) => c + offset), offset };
  }, [items, fit, dot, available]);

  // How far the list is scrolled, which the bigger dot follows; and the list, for the timeline to scroll.
  const list = useAnimatedRef<Animated.FlatList<Section>>();
  const scrollY = useSharedValue(0);
  const onScroll = useAnimatedScrollHandler((e) => {
    scrollY.set(e.contentOffset.y);
  });
  // How much the months' names show.
  const names = useSharedValue(0);
  const showNames = () => {
    'worklet';
    names.set(withTiming(1, { duration: NAMES_IN }));
  };
  const hideNames = () => {
    'worklet';
    names.set(withDelay(NAMES_LINGER_MS, withTiming(0, { duration: NAMES_OUT })));
  };
  // A finger on the timeline scrolls the list to where that is between two days' dots, as far between their days.
  const nearest = useSharedValue(-1);
  const follow = (y: number, animated: boolean) => {
    'worklet';
    if (centres.length === 0) return;
    scrollTo(list, 0, centres.length > 1 ? interpolate(y, centres, tops, Extrapolation.CLAMP) : 0, animated);
    let best = 0;
    let distance = Infinity;
    for (let i = 0; i < centres.length; i++) {
      const d = Math.abs(centres[i] - y);
      if (d < distance) {
        distance = d;
        best = i;
      }
    }
    // A tick each time it passes another day.
    if (best !== nearest.value) {
      nearest.set(best);
      runOnJS(Haptics.selectionAsync)();
    }
  };
  // Down the dots only: a sideways swipe gives way to the pages'.
  const scrub = usePanGesture({
    activeOffsetY: [-6, 6],
    failOffsetX: [-12, 12],
    block: pager ?? undefined,
    onActivate: (e) => {
      'worklet';
      showNames();
      follow(e.y, false);
    },
    onUpdate: (e) => {
      'worklet';
      follow(e.y, false);
    },
    onFinalize: () => {
      'worklet';
      hideNames();
    },
  });
  const tap = useTapGesture({
    onDeactivate: (e) => {
      'worklet';
      if (e.canceled) return;
      showNames();
      follow(e.y, true);
      hideNames();
    },
  });
  const gesture = useSimultaneousGestures(scrub, tap);

  // Under the last day, room for it to be scrolled right up to the top, as every other can be.
  const last = sections.at(-1);
  const below = Math.max(0, room - start - (last ? last.height - DAY_GAP : 0)) + insets.bottom + BOTTOM_SPACE;
  return (
    <View onLayout={(e) => setRoom(e.nativeEvent.layout.height)} style={{ flex: 1 }}>
      <Animated.FlatList
        ref={list}
        data={sections}
        keyExtractor={(s) => s.day.day}
        renderItem={({ item }) => <DaySection section={item} cell={cell} wide={wide} />}
        // Where each day is, from its posts: so it's known without drawing them, and the list can go straight to one.
        getItemLayout={(_, i) => ({ length: sections[i].height, offset: start + sections[i].top, index: i })}
        ListHeaderComponent={<View style={{ height: start }} />}
        ListFooterComponent={<View style={{ height: below }} />}
        onScroll={onScroll}
        scrollEventThrottle={16}
        showsVerticalScrollIndicator={false}
        initialNumToRender={6}
        windowSize={7}
      />
      {/* The timeline, down the right, its top level with the posts'. */}
      <GestureDetector gesture={gesture}>
        <View style={{ position: 'absolute', top: start, right: 0, width: GUTTER, height: Math.max(0, available) }}>
          <View style={{ marginTop: offset }}>
            <Dots items={items} fit={fit} dot={dot} names={names} tops={tops} scrollY={scrollY} />
          </View>
        </View>
      </GestureDetector>
    </View>
  );
});
