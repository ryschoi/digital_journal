import { memo, useMemo } from 'react';
import { Pressable, ScrollView, Text as RNText, useWindowDimensions, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { BOTTOM_SPACE } from '@/components/BoardHeader';
import type { Post } from '@/posts/types';
import { useTheme } from '@/theme/useTheme';

import { useHueColors, type DayLook } from './dayLook';

/** A day's square: how big, and the room between them. */
const GAP = 2;
const LEFT = 20;
const RIGHT = 20;
/** The room left of the squares for each month's name (and its year, on the newest month of each). */
const NAME_WIDTH = 60;
/** How much of its colour a day with one, two, or more posts shows. */
const WEIGHT = [0, 0.5, 0.75, 1];

const pad = (n: number) => String(n).padStart(2, '0');

/**
 * Every day you've been here, as a small square: a row for each month, newest at the top, the days of the month along it. A day
 * with posts is coloured by its photos (a plain light gray without any), more strongly the more it has; a day without any is a
 * faint empty square, so the gaps in the history show too. Tap a day with posts to go to them (`onPick`).
 */
export const DayWall = memo(function DayWall({
  posts,
  looks,
  top,
  onPick,
}: {
  posts: Post[];
  looks: Map<string, DayLook>;
  /** How far down it starts, under the header. */
  top: number;
  onPick: (day: string) => void;
}) {
  const { colors, type } = useTheme();
  const hues = useHueColors();
  const insets = useSafeAreaInsets();
  const { width } = useWindowDimensions();
  const square = Math.floor((width - LEFT - NAME_WIDTH - RIGHT - GAP * 30) / 31);
  // Every month from the newest post's back to the oldest's, newest first, with none left out.
  const months = useMemo(() => {
    if (posts.length === 0) return [];
    const newest = new Date(posts[0].createdAt);
    const oldest = new Date(posts[posts.length - 1].createdAt);
    const out: { year: number; month: number; days: number }[] = [];
    let y = newest.getFullYear();
    let m = newest.getMonth();
    while (y > oldest.getFullYear() || (y === oldest.getFullYear() && m >= oldest.getMonth())) {
      out.push({ year: y, month: m, days: new Date(y, m + 1, 0).getDate() });
      m -= 1;
      if (m < 0) {
        m = 11;
        y -= 1;
      }
    }
    return out;
  }, [posts]);
  return (
    <ScrollView
      showsVerticalScrollIndicator={false}
      contentContainerStyle={{ paddingTop: top, paddingBottom: insets.bottom + BOTTOM_SPACE, paddingLeft: LEFT, paddingRight: RIGHT, gap: GAP }}
    >
      {months.map((mo, i) => {
        const name = new Date(mo.year, mo.month, 1).toLocaleDateString(undefined, { month: 'short' });
        // The year goes with the newest month of each year.
        const newestOfYear = i === 0 || months[i - 1].year !== mo.year;
        return (
          <View key={`${mo.year}-${mo.month}`} style={{ flexDirection: 'row', alignItems: 'center', height: square }}>
            <RNText numberOfLines={1} style={[type.widgetCaption, { width: NAME_WIDTH, color: colors.onBoardMuted }]}>
              {newestOfYear ? `${name} ${mo.year}` : name}
            </RNText>
            <View style={{ flexDirection: 'row', gap: GAP }}>
              {Array.from({ length: mo.days }, (_, d) => {
                const key = `${mo.year}-${pad(mo.month + 1)}-${pad(d + 1)}`;
                const look = looks.get(key);
                if (!look) return <View key={d} style={{ width: square, height: square, borderRadius: 2, backgroundColor: colors.widgetFill }} />;
                return (
                  <Pressable
                    key={d}
                    onPress={() => onPick(key)}
                    accessibilityRole="button"
                    accessibilityLabel={`${name} ${d + 1}, ${look.count} ${look.count === 1 ? 'post' : 'posts'}`}
                    hitSlop={1}
                    style={{
                      width: square,
                      height: square,
                      borderRadius: 2,
                      backgroundColor: look.hue ? hues[look.hue] : colors.onBoard,
                      opacity: WEIGHT[Math.min(look.count, 3)],
                    }}
                  />
                );
              })}
            </View>
          </View>
        );
      })}
    </ScrollView>
  );
});

