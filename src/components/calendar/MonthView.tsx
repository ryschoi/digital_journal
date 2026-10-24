import { useMemo, useState } from 'react';
import { FlatList, Text as RNText, useWindowDimensions, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { BoardHeader, BOTTOM_SPACE, PAD } from '@/components/BoardHeader';
import { useHome } from '@/components/home/Home';
import { Text } from '@/components/ui';
import { parseDayKey, type Day } from '@/posts/days';
import { useTheme } from '@/theme/useTheme';

import { MonthGrid } from './MonthGrid';
import { SettingsButton } from './SettingsButton';

type Month = { year: number; month: number };

/** Every month from the earliest post up to this one, oldest first. */
function monthsSince(earliest: string | undefined): Month[] {
  const now = new Date();
  const start = earliest ? parseDayKey(earliest) : now;
  const months: Month[] = [];
  for (let d = new Date(start.getFullYear(), start.getMonth(), 1); d <= now; d.setMonth(d.getMonth() + 1)) {
    months.push({ year: d.getFullYear(), month: d.getMonth() });
  }
  return months;
}

/** All days, a month per page, stacked top to bottom. Opens on this month; swipe down to go back. */
export function MonthView({ days }: { days: Day[] }) {
  const { colors, space, type } = useTheme();
  const { openDay } = useHome();
  const insets = useSafeAreaInsets();
  const { width } = useWindowDimensions();
  // Each month fills the space between the header and the view switcher.
  const [pageHeight, setPageHeight] = useState(0);

  const byDay = useMemo(() => new Map(days.map((d) => [d.day, d])), [days]);
  // `days` is newest first.
  const months = useMemo(() => monthsSince(days.at(-1)?.day), [days]);
  // The page swiped to, out of how many months. The list remounts on the newest month when months are added, so an old page is dropped.
  const [page, setPage] = useState<{ index: number; of: number } | null>(null);
  const current = page?.of === months.length ? page.index : months.length - 1;
  const shown = new Date(months[current].year, months[current].month, 1);

  return (
    <View style={{ flex: 1 }}>
      <BoardHeader
        right={<SettingsButton />}
        title={
          <>
            <RNText style={[type.boardDateStrong, { color: colors.onBoardMuted }]}>
              {shown.toLocaleDateString(undefined, { month: 'long' })}
            </RNText>
            <RNText style={[type.boardDate, { color: colors.onBoardMuted }]}>{shown.getFullYear()}</RNText>
          </>
        }
      />

      <View style={{ flex: 1, marginBottom: insets.bottom + BOTTOM_SPACE }} onLayout={(e) => setPageHeight(e.nativeEvent.layout.height)}>
        {pageHeight > 0 ? (
          <FlatList
            pagingEnabled
            showsVerticalScrollIndicator={false}
            data={months}
            keyExtractor={(m) => `${m.year}-${m.month}`}
            getItemLayout={(_, index) => ({ length: pageHeight, offset: pageHeight * index, index })}
            initialScrollIndex={months.length - 1}
            // Remount when months are added (e.g. the first post in a new month) or the space changes, so it starts on the newest page.
            key={`${months.length}-${pageHeight}`}
            onScroll={(e) => {
              const index = Math.round(e.nativeEvent.contentOffset.y / pageHeight);
              if (index !== current) setPage({ index, of: months.length });
            }}
            scrollEventThrottle={64}
            renderItem={({ item }) => (
              <View style={{ height: pageHeight, paddingHorizontal: PAD - space[2], paddingTop: space[6] }}>
                <MonthGrid year={item.year} month={item.month} width={width - (PAD - space[2]) * 2} days={byDay} onOpen={openDay} />
              </View>
            )}
          />
        ) : null}

        {days.length === 0 ? (
          <Text style={{ color: colors.onBoardMuted, textAlign: 'center', paddingHorizontal: PAD, paddingBottom: space[5] }}>
            Days you post on will collect here. Only you can see them.
          </Text>
        ) : null}
      </View>
    </View>
  );
}
