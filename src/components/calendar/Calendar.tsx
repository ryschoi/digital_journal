import { useMemo, useState } from 'react';
import { Pressable, Text as RNText, useWindowDimensions, View } from 'react-native';
import { GestureDetector, useNativeGesture } from 'react-native-gesture-handler';
import Animated, { runOnJS, useAnimatedRef, useAnimatedScrollHandler, useSharedValue } from 'react-native-reanimated';

import { BoardHeader } from '@/components/BoardHeader';
import { byDay } from '@/posts/days';
import type { Post } from '@/posts/types';
import { useTheme } from '@/theme/useTheme';

import { MonthView } from './MonthView';
import { PageSwipe, PagerContext } from './pager';
import { PhotoMap } from './PhotoMap';
import { SongStack } from './SongStack';

/**
 * Looking back over your posts: the calendar, every song, and every photo,
 * side by side, swiped between. Their names run along the header, the one
 * you're on brightest; tap one to go to it, or swipe along the header to turn
 * the pages, even from the photo map, which keeps sideways drags for itself.
 */
export function Calendar({ posts }: { posts: Post[] }) {
  const { colors, space, type } = useTheme();
  const { width } = useWindowDimensions();
  const days = useMemo(() => byDay(posts), [posts]);
  // This month names the calendar's page; the month it's scrolled to is shown above it.
  const month = new Date();

  const pager = useAnimatedRef<Animated.ScrollView>();
  const x = useSharedValue(0);
  const [page, setPage] = useState(0);
  const shown = useSharedValue(0);
  const onScroll = useAnimatedScrollHandler((e) => {
    x.set(e.contentOffset.x);
    const p = Math.round(e.contentOffset.x / width);
    if (p !== shown.value) {
      shown.set(p);
      runOnJS(setPage)(p);
    }
  });
  const pagerGesture = useNativeGesture({ disallowInterruption: true, shouldCancelWhenOutside: false, disableReanimated: true });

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
  const context = useMemo(() => ({ gesture: pagerGesture, ref: pager, x, width, pages: titles.length }), [pagerGesture, pager, x, width, titles.length]);

  return (
    <PagerContext.Provider value={context}>
      <View style={{ flex: 1, backgroundColor: colors.board }}>
        <PageSwipe>
          <BoardHeader
            title={null}
            left={
              <View style={{ flexDirection: 'row', gap: space[4] }}>
                {titles.map((t, i) => (
                  <Pressable
                    key={t.label}
                    onPress={() => pager.current?.scrollTo({ x: i * width, animated: true })}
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

        <GestureDetector gesture={pagerGesture}>
          <Animated.ScrollView
            ref={pager}
            horizontal
            pagingEnabled
            bounces={false}
            showsHorizontalScrollIndicator={false}
            onScroll={onScroll}
            scrollEventThrottle={16}
            style={{ flex: 1 }}
          >
            <View style={{ width }}>
              <MonthView days={days} />
            </View>
            <View style={{ width }}>
              <SongStack posts={posts} />
            </View>
            <View style={{ width }}>
              <PhotoMap posts={posts} />
            </View>
          </Animated.ScrollView>
        </GestureDetector>
      </View>
    </PagerContext.Provider>
  );
}
