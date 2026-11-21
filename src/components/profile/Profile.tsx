import { memo, useEffect, useRef } from 'react';
import { ScrollView, type ScrollViewInstance } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { BOTTOM_SPACE, useHeaderHeight } from '@/components/BoardHeader';
import { MonthView, type Month } from '@/components/calendar/MonthView';
import { CollectionGrid } from '@/components/collections/CollectionGrid';
import type { Day } from '@/posts/days';
import type { Collection, Post } from '@/posts/types';
import { useTheme } from '@/theme/useTheme';

/**
 * Your profile, where the calendar was: the calendar at the top (its months scroll inside it), then your collections
 * under it; the page scrolls down to them. `active`, `onMonth` and `toThisMonth` are the calendar's (see MonthView); going
 * back to this month scrolls back up to the calendar too.
 */
export const Profile = memo(function Profile({
  days,
  posts,
  collections,
  active,
  onMonth,
  toThisMonth,
}: {
  days: Day[];
  posts: Post[];
  collections: Collection[];
  active: boolean;
  onMonth: (month: Month | null) => void;
  toThisMonth: number;
}) {
  const { space } = useTheme();
  const insets = useSafeAreaInsets();
  // It starts below the header and scrolls on up under it.
  const headerHeight = useHeaderHeight();
  const page = useRef<ScrollViewInstance>(null);
  useEffect(() => {
    if (toThisMonth) page.current?.scrollTo({ y: 0, animated: true });
  }, [toThisMonth]);
  return (
    <ScrollView ref={page} showsVerticalScrollIndicator={false} contentContainerStyle={{ paddingTop: headerHeight, paddingBottom: insets.bottom + BOTTOM_SPACE, gap: space[1] }}>
      <MonthView days={days} active={active} onMonth={onMonth} toThisMonth={toThisMonth} />
      <CollectionGrid collections={collections} posts={posts} />
    </ScrollView>
  );
});
