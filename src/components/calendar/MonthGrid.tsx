import { Image } from 'expo-image';
import { Pressable, StyleSheet, Text as RNText, View } from 'react-native';

import { dayKey, type Day } from '@/posts/days';
import { fullUri, useThumbUri } from '@/posts/thumbs';
import { textOf, type Photo, type Post } from '@/posts/types';
import { useTheme } from '@/theme/useTheme';

/** A week per row. */
export const COLUMNS = 7;

/** What a day shows in the grid: its newest photo, else its newest song's artwork, else some words from a post. */
type Cover = { image: string; photo?: Photo } | { text: string } | { song: true };

function cover(posts: Post[]): Cover | null {
  const photo = posts.find((p) => p.kind === 'photo');
  if (photo?.kind === 'photo') return { image: fullUri(photo.photos[0]), photo: photo.photos[0] };
  const song = posts.find((p) => p.kind === 'song');
  if (song?.kind === 'song' && song.song.artworkUrl) return { image: song.song.artworkUrl };
  const words = posts.map((p) => textOf(p).trim()).find(Boolean);
  if (words) return { text: words };
  return song ? { song: true } : null;
}

/** A day's picture: a photo's thumbnail (once it's made, for photos posted before they were saved with one), or a song's artwork. */
function DayImage({ uri, photo }: { uri: string; photo?: Photo }) {
  const thumb = useThumbUri(photo);
  return <Image source={{ uri: thumb ?? uri }} contentFit="cover" style={StyleSheet.absoluteFill} transition={150} />;
}

/** The date number, drawn over each day. */
const NUMBER = { fontSize: 16, lineHeight: 20 };

/** Weekday initials, Sunday first, in the device's language. */
const WEEKDAYS = Array.from({ length: 7 }, (_, i) => new Date(2026, 0, 4 + i).toLocaleDateString(undefined, { weekday: 'narrow' }));

/** The weekday initials, Sunday first, to sit over the months' columns. */
export function Weekdays({ width }: { width: number }) {
  const { colors, type } = useTheme();
  return (
    <View style={{ width, flexDirection: 'row' }}>
      {WEEKDAYS.map((d, i) => (
        <RNText key={i} style={[type.widgetCaption, { flex: 1, textAlign: 'center', color: colors.onBoardMuted }]}>
          {d}
        </RNText>
      ))}
    </View>
  );
}

/**
 * One month as a calendar, a week per row, Sunday first (see `Weekdays`). Days with posts
 * show a cover with the date on top; the rest are dots, fading out past today.
 */
export function MonthGrid({
  year,
  month,
  width,
  days,
  onOpen,
}: {
  year: number;
  /** 0-based, as in `Date`. */
  month: number;
  width: number;
  days: Map<string, Day>;
  onOpen: (day: string) => void;
}) {
  const { colors, radius, shadow, space, type } = useTheme();
  const cell = width / COLUMNS;
  const thumb = Math.round(cell * 0.9);
  const count = new Date(year, month + 1, 0).getDate();
  // Blank cells before the 1st, so it lands under its weekday.
  const lead = new Date(year, month, 1).getDay();
  const today = dayKey();
  const row = (date: number) => Math.floor((lead + date - 1) / COLUMNS);
  // Each week is its own row, padded with blanks so every date sits under its weekday.
  const weeks: (number | null)[][] = [];
  for (let i = 0; i < lead + count; i += COLUMNS) {
    weeks.push(Array.from({ length: COLUMNS }, (_, j) => (i + j < lead || i + j >= lead + count ? null : i + j - lead + 1)));
  }
  const todayRow = today.startsWith(dayKey(new Date(year, month, 1)).slice(0, 8)) ? row(Number(today.slice(8))) : null;

  return (
    <View style={{ width, gap: space[2] }}>
      {weeks.map((week, w) => (
        <View key={w} style={{ flexDirection: 'row' }}>
          {week.map((date, i) => {
            if (date === null) return <View key={`blank-${i}`} style={{ flex: 1, height: cell }} />;
            const key = dayKey(new Date(year, month, date));
            const entry = days.get(key);
            const c = entry ? cover(entry.posts) : null;
            const future = key > today;
            const isToday = key === today;
            const label = new Date(year, month, date).toLocaleDateString(undefined, { month: 'long', day: 'numeric' });
            // Past days stay solid; future ones fade a little more each row.
            const rowsAhead = todayRow === null ? 1 : row(date) - todayRow;
            const opacity = future ? Math.max(0.15, 1 - rowsAhead * 0.2) : 1;

            let content;
            if (c) {
              content = (
                <View
                  style={{
                    width: thumb,
                    height: thumb,
                    borderRadius: radius.m,
                    overflow: 'hidden',
                    backgroundColor: colors.widgetFill,
                    boxShadow: shadow.high,
                    justifyContent: 'center',
                    alignItems: 'center',
                    padding: 4,
                  }}
                >
                  {'image' in c ? (
                    <DayImage uri={c.image} photo={c.photo} />
                  ) : 'text' in c ? (
                    // Muted, so the date on top stays readable.
                    <RNText numberOfLines={3} style={[type.widgetCaption, { fontSize: 9, lineHeight: 11, color: colors.onBoardMuted, textAlign: 'center' }]}>
                      {c.text}
                    </RNText>
                  ) : null}
                </View>
              );
            } else if (isToday) {
              // Today, still empty: a faint tile waiting to be filled.
              content = <View style={{ width: thumb, height: thumb, borderRadius: radius.m, backgroundColor: colors.widgetFill }} />;
            } else {
              content = <View style={{ width: 5, height: 5, borderRadius: 2.5, backgroundColor: colors.onBoardMuted }} />;
            }

            return (
              <Pressable
                key={key}
                disabled={future}
                onPress={() => onOpen(key)}
                accessibilityRole="button"
                accessibilityLabel={entry ? label : `${label}, empty`}
                style={({ pressed }) => ({ flex: 1, alignItems: 'center', opacity: pressed ? 0.6 : opacity })}
              >
                <View style={{ alignSelf: 'stretch', height: cell, alignItems: 'center', justifyContent: 'center' }}>
                  {content}
                  {c ? (
                    <View pointerEvents="none" style={[StyleSheet.absoluteFill, { alignItems: 'center', justifyContent: 'center' }]}>
                      <RNText
                        style={[
                          type.boardDateStrong,
                          NUMBER,
                          { color: colors.onBoard },
                          // A soft halo so the number reads over bright photos.
                          'image' in c ? { textShadowColor: colors.board, textShadowRadius: 4, textShadowOffset: { width: 0, height: 0 } } : null,
                        ]}
                      >
                        {date}
                      </RNText>
                    </View>
                  ) : null}
                </View>
              </Pressable>
            );
          })}
        </View>
      ))}
    </View>
  );
}
