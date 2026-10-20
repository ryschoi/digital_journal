import { Image } from 'expo-image';
import { Pressable, StyleSheet, Text as RNText, View } from 'react-native';

import { dayKey, type EntryContent } from '@/entries/entries';
import { useTheme } from '@/theme/useTheme';
import type { Widget } from '@/widgets/types';

/** A week per row. */
export const COLUMNS = 7;

/** What a day shows in the grid: its first photo, else its first song's artwork, else a note's opening words. */
type Cover = { image: string } | { text: string } | { song: true };

function cover(widgets: Widget[]): Cover | null {
  const photo = widgets.find((w) => (w.kind === 'photo' || w.kind === 'stamp') && w.jpeg);
  if (photo && (photo.kind === 'photo' || photo.kind === 'stamp')) return { image: `data:image/jpeg;base64,${photo.jpeg}` };
  const song = widgets.find((w) => w.kind === 'spotify');
  if (song?.kind === 'spotify' && song.artworkUrl) return { image: song.artworkUrl };
  const note = widgets.find((w) => (w.kind === 'note' || w.kind === 'caption') && w.text.trim());
  if (note && (note.kind === 'note' || note.kind === 'caption')) return { text: note.text.trim() };
  return song ? { song: true } : null;
}

/** The date number, drawn over each day. */
const NUMBER = { fontSize: 16, lineHeight: 20 };

/** Weekday initials, Sunday first, in the device's language. */
const WEEKDAYS = Array.from({ length: 7 }, (_, i) => new Date(2026, 0, 4 + i).toLocaleDateString(undefined, { weekday: 'narrow' }));

/**
 * One month as a calendar, a week per row, Sunday first. Days with an entry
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
  days: Map<string, EntryContent>;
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
      <View style={{ flexDirection: 'row' }}>
        {WEEKDAYS.map((d, i) => (
          <RNText key={i} style={[type.widgetCaption, { flex: 1, textAlign: 'center', color: colors.onBoardMuted }]}>
            {d}
          </RNText>
        ))}
      </View>
      {weeks.map((week, w) => (
        <View key={w} style={{ flexDirection: 'row' }}>
          {week.map((date, i) => {
            if (date === null) return <View key={`blank-${i}`} style={{ flex: 1, height: cell }} />;
            const key = dayKey(new Date(year, month, date));
            const entry = days.get(key);
            const c = entry ? cover(entry.widgets) : null;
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
                    <Image source={{ uri: c.image }} contentFit="cover" style={StyleSheet.absoluteFill} transition={150} />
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
