import { Image } from 'expo-image';
import { Pressable, StyleSheet, Text as RNText, View } from 'react-native';

import { Icon } from '@/components/today/Icon';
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

/** A small tilt that's the same for a day every time, so the covers look stuck on by hand. */
const tilt = (date: number) => `${((date * 37) % 9) - 4}deg`;

/** Height of the date number under each day. */
const NUMBER = 16;

/** Weekday initials, Sunday first, in the device's language. */
const WEEKDAYS = Array.from({ length: 7 }, (_, i) => new Date(2026, 0, 4 + i).toLocaleDateString(undefined, { weekday: 'narrow' }));

/**
 * One month as a calendar, a week per row, Sunday first. Days with an entry
 * show a cover; the rest are dots, fading out past today. Each day's number
 * sits under it.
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
  const thumb = Math.round(cell * 0.8);
  const count = new Date(year, month + 1, 0).getDate();
  // Blank cells before the 1st, so it lands under its weekday.
  const lead = new Date(year, month, 1).getDay();
  const today = dayKey();
  const row = (date: number) => Math.floor((lead + date - 1) / COLUMNS);
  const todayRow = today.startsWith(dayKey(new Date(year, month, 1)).slice(0, 8)) ? row(Number(today.slice(8))) : null;

  return (
    <View style={{ width, gap: space[2] }}>
      <View style={{ flexDirection: 'row' }}>
        {WEEKDAYS.map((d, i) => (
          <RNText key={i} style={[type.widgetCaption, { width: cell, textAlign: 'center', color: colors.onBoardMuted }]}>
            {d}
          </RNText>
        ))}
      </View>
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', rowGap: space[2] }}>
        {Array.from({ length: lead }, (_, i) => (
          <View key={`lead-${i}`} style={{ width: cell, height: cell + NUMBER }} />
        ))}
        {Array.from({ length: count }, (_, i) => {
          const date = i + 1;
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
                  transform: [{ rotate: tilt(date) }],
                  justifyContent: 'center',
                  alignItems: 'center',
                  padding: 4,
                }}
              >
                {'image' in c ? (
                  <Image source={{ uri: c.image }} contentFit="cover" style={StyleSheet.absoluteFill} transition={150} />
                ) : 'text' in c ? (
                  <RNText numberOfLines={3} style={[type.widgetCaption, { fontSize: 9, lineHeight: 11, color: colors.onBoard, textAlign: 'center' }]}>
                    {c.text}
                  </RNText>
                ) : (
                  <Icon ios="music.note" material="music_note" size={16} color={colors.onBoardMuted} />
                )}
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
              style={({ pressed }) => ({ width: cell, alignItems: 'center', opacity: pressed ? 0.6 : opacity })}
            >
              <View style={{ width: cell, height: cell, alignItems: 'center', justifyContent: 'center' }}>{content}</View>
              <RNText
                style={[
                  isToday ? type.boardDateStrong : type.widgetCaption,
                  { fontSize: 12, lineHeight: NUMBER, color: isToday ? colors.onBoard : colors.onBoardMuted },
                ]}
              >
                {date}
              </RNText>
            </Pressable>
          );
        })}
      </View>
    </View>
  );
}
