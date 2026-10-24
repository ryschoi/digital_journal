import { BlurTargetView } from 'expo-blur';
import { useMemo, useRef, useState } from 'react';
import { FlatList, Pressable, Text as RNText, View, type ViewInstance } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { useHome } from '@/components/home/Home';
import { WidgetView } from '@/components/today/WidgetView';
import { Text } from '@/components/ui';
import { parseDayKey, type EntryContent } from '@/entries/entries';
import { useTheme } from '@/theme/useTheme';
import { GAP, layout, RADIUS, withPositions } from '@/widgets/layout';
import { onGrid } from '@/widgets/types';

import { CalendarHeader, PAD, SWITCHER_SPACE, useFloatingHeaderHeight } from './CalendarHeader';

/**
 * Every day's board, newest first, one after another as a single long board.
 * Each is laid out exactly as on its own day, a widget gap apart. The header
 * shows the date of whichever board is at the top. Tap a board to open its day.
 */
export function MapView({ days }: { days: EntryContent[] }) {
  const { colors, space, type } = useTheme();
  const { openDay } = useHome();
  const insets = useSafeAreaInsets();
  const headerHeight = useFloatingHeaderHeight();
  // What the header blurs on Android.
  const blurTarget = useRef<ViewInstance>(null);

  // Each day's layout, and where its board starts down the list.
  const boards = useMemo(() => {
    const laid = days.map((d) => {
      const widgets = withPositions(d.widgets);
      const { rects, height } = layout(widgets);
      // Stickers float above the grid's widgets, so they're drawn last.
      const ordered = [...widgets.filter(onGrid), ...widgets.filter((w) => !onGrid(w))];
      return { day: d.day, widgets: ordered, rects, height, length: height + GAP };
    });
    const offsets = laid.reduce<number[]>((acc, b, i) => [...acc, i === 0 ? 0 : acc[i - 1] + laid[i - 1].length], []);
    return laid.map((b, i) => ({ ...b, offset: offsets[i] }));
  }, [days]);

  // The board under the header: the last one that starts at or above the scroll position.
  const [top, setTop] = useState(0);
  function onScroll(y: number) {
    let i = 0;
    while (i + 1 < boards.length && boards[i + 1].offset <= y) i++;
    setTop(i);
  }

  const shown = boards[Math.min(top, boards.length - 1)];
  const date = shown ? parseDayKey(shown.day) : new Date();
  const thisYear = date.getFullYear() === new Date().getFullYear();

  return (
    <View style={{ flex: 1 }}>
      <BlurTargetView ref={blurTarget} style={{ flex: 1 }}>
        <FlatList
          data={boards}
          keyExtractor={(b) => b.day}
          getItemLayout={(_, index) => ({ length: boards[index].length, offset: boards[index].offset, index })}
          onScroll={(e) => onScroll(e.nativeEvent.contentOffset.y)}
          scrollEventThrottle={16}
          contentContainerStyle={{ paddingTop: headerHeight, paddingBottom: insets.bottom + SWITCHER_SPACE }}
          // Boards full of photos are heavy, so only a few screens' worth are kept drawn.
          windowSize={5}
          initialNumToRender={3}
          renderItem={({ item }) => (
            <Pressable
              onPress={() => openDay(item.day)}
              accessibilityRole="button"
              accessibilityLabel={parseDayKey(item.day).toLocaleDateString(undefined, { weekday: 'long', month: 'long', day: 'numeric' })}
              style={{ height: item.length }}
            >
              <View style={{ marginLeft: PAD, height: item.height }}>
                {item.widgets.map((w) => {
                  const rect = item.rects[w.id];
                  return (
                    <View key={w.id} style={{ position: 'absolute', left: rect.x, top: rect.y }}>
                      <WidgetView widget={w} width={rect.width} height={rect.height} radius={w.kind === 'caption' ? 0 : RADIUS} />
                    </View>
                  );
                })}
              </View>
            </Pressable>
          )}
          ListEmptyComponent={
            <Text style={{ color: colors.onBoardMuted, textAlign: 'center', paddingHorizontal: PAD, paddingTop: space[6] }}>
              Every board you make will join up here, one long board of your days.
            </Text>
          }
        />
      </BlurTargetView>

      <CalendarHeader
        floating
        blurTarget={blurTarget}
        title={
          shown ? (
            <>
              {/* Full white, to read over the boards blurred behind it. */}
              <RNText style={[type.boardDate, { color: colors.onBoard }]}>
                {date.toLocaleDateString(undefined, { weekday: 'short' })}
              </RNText>
              <RNText style={[type.boardDateStrong, { color: colors.onBoard }]}>
                {date.toLocaleDateString(undefined, thisYear ? { month: 'short', day: 'numeric' } : { month: 'short', day: 'numeric', year: 'numeric' })}
              </RNText>
            </>
          ) : null
        }
      />
    </View>
  );
}
