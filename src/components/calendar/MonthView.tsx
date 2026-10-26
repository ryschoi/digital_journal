import { useCallback, useMemo, useState } from 'react';
import { FlatList, Text as RNText, useWindowDimensions, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { BoardHeader, BOTTOM_SPACE, PAD } from '@/components/BoardHeader';
import { useHome } from '@/components/home/Home';
import { Text } from '@/components/ui';
import { parseDayKey, type Day } from '@/posts/days';
import { useTheme } from '@/theme/useTheme';

import { MonthGrid, Weekdays } from './MonthGrid';
import { SettingsButton } from './SettingsButton';

type Month = { year: number; month: number };

/** Every month from the earliest post up to this one, newest first. */
function monthsSince(earliest: string | undefined): Month[] {
  const now = new Date();
  // TEMP: start from September 2026 to preview several months. Revert to `earliest ? parseDayKey(earliest) : now`.
  const start = new Date(2026, 8, 1);
  const months: Month[] = [];
  for (let d = new Date(start.getFullYear(), start.getMonth(), 1); d <= now; d.setMonth(d.getMonth() + 1)) {
    months.push({ year: d.getFullYear(), month: d.getMonth() });
  }
  return months.reverse();
}

/** All days, months stacked top to bottom and scrolling freely. Opens on this month; scroll up to go back. */
export function MonthView({ days }: { days: Day[] }) {
  const { colors, space, type } = useTheme();
  const { openDay } = useHome();
  const insets = useSafeAreaInsets();
  const { width } = useWindowDimensions();
  const gridWidth = width - (PAD - space[2]) * 2;

  const byDay = useMemo(() => new Map(days.map((d) => [d.day, d])), [days]);
  // `days` is newest first.
  const months = useMemo(() => monthsSince(days.at(-1)?.day), [days]);
  // The month at the top of the screen, named in the header.
  const [top, setTop] = useState<string | null>(null);
  const shownMonth = months.find((m) => `${m.year}-${m.month}` === top) ?? months[0];
  const shown = new Date(shownMonth.year, shownMonth.month, 1);
  // The list is inverted (newest at the bottom), so the top of the screen is the highest index in view.
  // Stable, as FlatList doesn't allow it to change.
  const onViewableItemsChanged = useCallback(({ viewableItems }: { viewableItems: { key: string; index?: number | null }[] }) => {
    const highest = viewableItems.reduce<(typeof viewableItems)[number] | null>((a, v) => (!a || (v.index ?? 0) > (a.index ?? 0) ? v : a), null);
    if (highest) setTop(highest.key);
  }, []);

  return (
    <View style={{ flex: 1 }}>
      <BoardHeader
        right={<SettingsButton />}
        title={
          <>
            <RNText style={[type.boardDateStrong, { color: colors.onBoardMuted }]}>
              {shown.toLocaleDateString(undefined, { month: 'short' })}
            </RNText>
            <RNText style={[type.boardDate, { color: colors.onBoardMuted }]}>{shown.getFullYear()}</RNText>
          </>
        }
      />

      {/* Shown once, above every month. */}
      <View style={{ paddingHorizontal: PAD - space[2], paddingTop: space[6], paddingBottom: space[2] }}>
        <Weekdays width={gridWidth} />
      </View>

      <View style={{ flex: 1, marginBottom: insets.bottom + BOTTOM_SPACE }}>
        <FlatList
          // Inverted, so it opens on this month at the bottom without measuring every month first.
          inverted
          showsVerticalScrollIndicator={false}
          data={months}
          keyExtractor={(m) => `${m.year}-${m.month}`}
          onViewableItemsChanged={onViewableItemsChanged}
          viewabilityConfig={{ itemVisiblePercentThreshold: 50 }}
          renderItem={({ item }) => (
            <View style={{ paddingHorizontal: PAD - space[2], paddingBottom: space[6] }}>
              <MonthGrid year={item.year} month={item.month} width={gridWidth} days={byDay} onOpen={openDay} />
            </View>
          )}
        />

        {days.length === 0 ? (
          <Text style={{ color: colors.onBoardMuted, textAlign: 'center', paddingHorizontal: PAD, paddingBottom: space[5] }}>
            Days you post on will collect here. Only you can see them.
          </Text>
        ) : null}
      </View>
    </View>
  );
}
