import { router } from 'expo-router';
import { useMemo, useState } from 'react';
import { FlatList, Text as RNText, StyleSheet, useWindowDimensions, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { MonthGrid } from '@/components/calendar/MonthGrid';
import { GlassButton } from '@/components/today/Glass';
import { Icon } from '@/components/today/Icon';
import { Text } from '@/components/ui';
import { dayKey, parseDayKey } from '@/entries/entries';
import { useDays } from '@/entries/useEntries';
import { useTheme } from '@/theme/useTheme';

/** Same margins and header row as the day screen (DayBoard). */
const PAD = 28;
const HEADER_ROW = 36;

type Month = { year: number; month: number };

/** Every month from the earliest entry up to this one, oldest first. */
function monthsSince(earliest: string | undefined): Month[] {
  const now = new Date();
  const start = earliest ? parseDayKey(earliest) : now;
  const months: Month[] = [];
  for (let d = new Date(start.getFullYear(), start.getMonth(), 1); d <= now; d.setMonth(d.getMonth() + 1)) {
    months.push({ year: d.getFullYear(), month: d.getMonth() });
  }
  return months;
}

/** All days, a month per page. Opens on this month; swipe right to go back. */
export default function Days() {
  const { days } = useDays();
  const { colors, space, type } = useTheme();
  const insets = useSafeAreaInsets();
  const { width } = useWindowDimensions();

  const byDay = useMemo(() => new Map(days.map((d) => [d.day, d])), [days]);
  // `days` is newest first.
  const months = useMemo(() => monthsSince(days.at(-1)?.day), [days]);
  // The page swiped to, out of how many months. The list remounts on the newest month when months are added, so an old page is dropped.
  const [page, setPage] = useState<{ index: number; of: number } | null>(null);
  const current = page?.of === months.length ? page.index : months.length - 1;
  const shown = new Date(months[current].year, months[current].month, 1);

  function open(day: string) {
    if (day === dayKey()) router.navigate('/');
    else router.push({ pathname: '/day/[date]', params: { date: day } });
  }

  return (
    <View style={{ flex: 1, backgroundColor: colors.board }}>
      <View style={{ paddingTop: insets.top + 10, paddingHorizontal: PAD }}>
        <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', height: HEADER_ROW }}>
          <GlassButton
            icon={<Icon ios="chevron.left" material="chevron_left" size={16} color={colors.onBoard} />}
            onPress={() => router.back()}
            accessibilityLabel="Back"
          />
          <GlassButton
            icon={<Icon ios="gearshape" material="settings" size={16} color={colors.onBoard} />}
            onPress={() => router.push('/settings')}
            accessibilityLabel="Settings"
          />
          <View
            pointerEvents="none"
            style={[StyleSheet.absoluteFill, { flexDirection: 'row', gap: 4, alignItems: 'center', justifyContent: 'center' }]}
          >
            <RNText style={[type.boardDateStrong, { color: colors.onBoardMuted }]}>
              {shown.toLocaleDateString(undefined, { month: 'long' })}
            </RNText>
            <RNText style={[type.boardDate, { color: colors.onBoardMuted }]}>{shown.getFullYear()}</RNText>
          </View>
        </View>
      </View>

      <FlatList
        horizontal
        pagingEnabled
        showsHorizontalScrollIndicator={false}
        data={months}
        keyExtractor={(m) => `${m.year}-${m.month}`}
        getItemLayout={(_, index) => ({ length: width, offset: width * index, index })}
        initialScrollIndex={months.length - 1}
        // Remount when months are added (e.g. the first entry in a new month), so it starts on the newest page.
        key={months.length}
        onMomentumScrollEnd={(e) => setPage({ index: Math.round(e.nativeEvent.contentOffset.x / width), of: months.length })}
        renderItem={({ item }) => (
          <View style={{ width, paddingHorizontal: PAD - space[2], paddingTop: space[6] }}>
            <MonthGrid year={item.year} month={item.month} width={width - (PAD - space[2]) * 2} days={byDay} onOpen={open} />
          </View>
        )}
        style={{ flex: 1 }}
      />

      {days.length === 0 ? (
        <Text style={{ color: colors.onBoardMuted, textAlign: 'center', paddingHorizontal: PAD, paddingBottom: space[5] }}>
          Days you add widgets to will collect here. Only you can see them.
        </Text>
      ) : null}

      {months.length > 1 ? (
        <View style={{ flexDirection: 'row', justifyContent: 'center', gap: space[2], paddingBottom: insets.bottom + space[4] }}>
          {months.map((m, i) => (
            <View
              key={`${m.year}-${m.month}`}
              style={{ width: 6, height: 6, borderRadius: 3, backgroundColor: colors.onBoard, opacity: i === current ? 0.9 : 0.3 }}
            />
          ))}
        </View>
      ) : (
        <View style={{ height: insets.bottom + space[4] }} />
      )}
    </View>
  );
}
