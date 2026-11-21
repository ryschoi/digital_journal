import { useContext } from 'react';
import { Pressable, Text as RNText, View } from 'react-native';
import Animated, { Easing, Keyframe, LayoutAnimationConfig } from 'react-native-reanimated';

import { BoardHeader, useHeaderHeight } from '@/components/BoardHeader';
import { READABLE, TopBlur } from '@/components/TopBlur';
import { PagerContext, PageSwipe } from '@/components/home/pager';
import type { Month } from '@/components/calendar/MonthView';
import { Icon } from '@/components/feed/Icon';
import { useTheme } from '@/theme/useTheme';

/** How the Posts page shows them: scattered on the map, or one after another down the page as a feed. */
export type PhotosView = 'map' | 'feed';
/** The Posts page, counting from the calendar. */
const PHOTOS = 1;
/** The view button's new icon turns in as the Posts page switches, in step with it. */
const ICON_IN = new Keyframe({
  0: { opacity: 0, transform: [{ rotate: '-90deg' }, { scale: 0.6 }] },
  100: { opacity: 1, transform: [{ rotate: '0deg' }, { scale: 1 }], easing: Easing.out(Easing.back(1.6)) },
}).duration(320);
/** How far either side of the header's bottom edge its blur fades out over. */
const BLUR_BELOW = 20;

/**
 * The names of the pages along the top: the month scrolled to (`month`, this one if none), Posts, Songs, the one you're
 * on (`page`) brightest. Tap one to go to it (the month and year, once you're on the calendar, goes back to this month:
 * `onThisMonth`), or swipe along it to turn the pages, even from the photo map, which keeps sideways drags for itself. It
 * stays put while the pages move under it. On the Posts page, a button on the right switches it between the map and the
 * feed (`view`, `onView`).
 */
export function CalendarHeader({
  page,
  month: shown,
  onThisMonth,
  view,
  onView,
}: {
  page: number;
  month: Month | null;
  onThisMonth: () => void;
  view: PhotosView;
  onView: (view: PhotosView) => void;
}) {
  const { colors, space, type } = useTheme();
  const pager = useContext(PagerContext);
  const width = pager?.width ?? 0;
  const month = shown ? new Date(shown.year, shown.month, 1) : new Date();
  const headerHeight = useHeaderHeight();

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
    { label: 'Posts', title: (color: string) => <RNText style={[type.boardDateStrong, { color }]}>Posts</RNText> },
    { label: 'Songs', title: (color: string) => <RNText style={[type.boardDateStrong, { color }]}>Songs</RNText> },
  ];

  return (
    <View pointerEvents="box-none" style={{ position: 'absolute', left: 0, right: 0, top: 0 }}>
      {/* What scrolls up under the header blurs and fades out there, as on the feed, rather than being cut off in a line. The
          fade straddles the header's bottom edge, so it's over before the pages' own tops. */}
      <TopBlur height={headerHeight + BLUR_BELOW} solid={(headerHeight - BLUR_BELOW) / (headerHeight + BLUR_BELOW)} {...READABLE} />
      <PageSwipe>
        <BoardHeader
          title={null}
          left={
            <View style={{ flexDirection: 'row', gap: space[4] }}>
              {titles.map((t, i) => (
                <Pressable
                  key={t.label}
                  onPress={() =>
                    i === 0 && page === 0 ? onThisMonth() : pager?.ref.current?.scrollTo({ x: i * width, animated: true })
                  }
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
          right={
            page === PHOTOS ? (
              // Its icon turns in on each switch, but not as the button appears (on swiping to the page).
              <LayoutAnimationConfig skipEntering>
                {/* Just the icon, no circle behind it, like the page names beside it. */}
                <Pressable
                  onPress={() => onView(view === 'map' ? 'feed' : 'map')}
                  accessibilityRole="button"
                  accessibilityLabel={view === 'map' ? 'Show as a feed' : 'Show on the map'}
                  hitSlop={12}
                  style={({ pressed }) => ({ opacity: pressed ? 0.6 : 1 })}
                >
                  {/* Keyed, so each switch turns the new icon in. */}
                  <Animated.View key={view} entering={ICON_IN}>
                    {view === 'map' ? (
                      <Icon ios="rectangle.grid.1x2" material="view_agenda" size={20} color={colors.onBoard} />
                    ) : (
                      <Icon ios="photo.on.rectangle.angled" material="dashboard" size={20} color={colors.onBoard} />
                    )}
                  </Animated.View>
                </Pressable>
              </LayoutAnimationConfig>
            ) : undefined
          }
        />
      </PageSwipe>
    </View>
  );
}
