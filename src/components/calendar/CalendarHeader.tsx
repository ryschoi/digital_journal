import { useContext } from 'react';
import { Pressable, Text as RNText, View } from 'react-native';
import Animated, { useAnimatedStyle } from 'react-native-reanimated';

import { BoardHeader } from '@/components/BoardHeader';
import { PagerContext, PageSwipe } from '@/components/home/pager';
import type { Month } from '@/components/calendar/MonthView';
import { useTheme } from '@/theme/useTheme';

/** Where the calendar's pages start, after the feed. */
const FIRST = 1;

/**
 * The names of the calendar's pages along the top: the month scrolled to (`month`, this one if none), Songs, Photos,
 * the one you're on (`page`, counting from the calendar) brightest. Tap one to
 * go to it, or swipe along it to turn the pages, even from the photo map,
 * which keeps sideways drags for itself. It slides in with the calendar from
 * the feed, then stays put while you move between the calendar's pages.
 */
export function CalendarHeader({ page, month: shown }: { page: number; month: Month | null }) {
  const { colors, space, type } = useTheme();
  const pager = useContext(PagerContext);
  const width = pager?.width ?? 0;
  const month = shown ? new Date(shown.year, shown.month, 1) : new Date();

  const slide = useAnimatedStyle(() => ({
    transform: [{ translateX: Math.max(0, FIRST * width - (pager?.x.value ?? 0)) }],
  }));

  const titles = [
    {
      label: 'Calendar',
      title: (color: string) => (
        <>
          <RNText style={[type.boardDateStrong, { color }]}>{month.toLocaleDateString(undefined, { month: 'short' })}</RNText>
          <RNText style={[type.boardDate, { color }]}>{month.getFullYear()}</RNText>
        </>
      ),
    },
    { label: 'Songs', title: (color: string) => <RNText style={[type.boardDateStrong, { color }]}>Songs</RNText> },
    { label: 'Photos', title: (color: string) => <RNText style={[type.boardDateStrong, { color }]}>Photos</RNText> },
  ];

  return (
    <Animated.View pointerEvents="box-none" style={[{ position: 'absolute', left: 0, right: 0, top: 0 }, slide]}>
      <PageSwipe>
        <BoardHeader
          title={null}
          left={
            <View style={{ flexDirection: 'row', gap: space[4] }}>
              {titles.map((t, i) => (
                <Pressable
                  key={t.label}
                  onPress={() => pager?.ref.current?.scrollTo({ x: (FIRST + i) * width, animated: true })}
                  accessibilityRole="tab"
                  accessibilityLabel={t.label}
                  accessibilityState={{ selected: i === page }}
                  hitSlop={8}
                  style={({ pressed }) => ({ flexDirection: 'row', gap: 4, opacity: pressed ? 0.6 : 1 })}
                >
                  {t.title(i === page ? colors.onBoard : colors.onBoardMuted)}
                </Pressable>
              ))}
            </View>
          }
        />
      </PageSwipe>
    </Animated.View>
  );
}
