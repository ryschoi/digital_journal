import { useContext } from 'react';
import { Pressable, Text as RNText, View } from 'react-native';
import Animated, { Easing, Keyframe, LayoutAnimationConfig } from 'react-native-reanimated';

import { BoardHeader, useHeaderHeight } from '@/components/BoardHeader';
import { READABLE, TopBlur } from '@/components/TopBlur';
import { PagerContext, PageSwipe } from '@/components/home/pager';
import { SettingsButton } from '@/components/calendar/SettingsButton';
import { Icon } from '@/components/feed/Icon';
import type { PhotosView } from '@/components/feed/MapFeed';
import { useTheme } from '@/theme/useTheme';

/** The Posts page, the first. */
const PHOTOS = 0;
/** The Timeline page, the second, shows in the same views. */
const TIMELINE = 1;
/** The view button's new icon turns in as the Posts page switches, in step with it. */
const ICON_IN = new Keyframe({
  0: { opacity: 0, transform: [{ rotate: '-90deg' }, { scale: 0.6 }] },
  100: { opacity: 1, transform: [{ rotate: '0deg' }, { scale: 1 }], easing: Easing.out(Easing.back(1.6)) },
}).duration(320);
/** How far either side of the header's bottom edge its blur fades out over. */
const BLUR_BELOW = 20;

/**
 * The names of the pages along the top: Posts, Timeline, Collections, Songs, the one you're
 * on (`page`) brightest. Tap one to go to it, or swipe along it to turn the pages, even from the photo map, which keeps sideways drags for itself. It
 * stays put while the pages move under it. On the Posts page, a button on the right switches it between the grid and the
 * feed (`view`, `onView`).
 */
export function CalendarHeader({
  page,
  view,
  onView,
}: {
  page: number;
  view: PhotosView;
  onView: (view: PhotosView) => void;
}) {
  const { colors, space, type } = useTheme();
  const pager = useContext(PagerContext);
  const width = pager?.width ?? 0;
  const headerHeight = useHeaderHeight();

  const titles = [
    { label: 'Posts', title: (color: string) => <RNText style={[type.boardDateStrong, { color }]}>Posts</RNText> },
    { label: 'Timeline', title: (color: string) => <RNText style={[type.boardDateStrong, { color }]}>Timeline</RNText> },
    { label: 'Collections', title: (color: string) => <RNText style={[type.boardDateStrong, { color }]}>Collections</RNText> },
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
                  onPress={() => pager?.ref.current?.scrollTo({ x: i * width, animated: true })}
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
            page === PHOTOS || page === TIMELINE ? (
              <View style={{ flexDirection: 'row', alignItems: 'center', gap: space[3] }}>
                <SettingsButton />
                <ViewToggle view={view} onView={onView} views={['grid', 'feed']} />
              </View>
            ) : undefined
          }
        />
      </PageSwipe>
    </View>
  );
}

/**
 * Switches posts between the views they show in (see MapFeed; the map and the feed unless `views` says otherwise), one after
 * the other: its icon is the next one's, with no circle behind it, and turns in on each switch, but not as the button appears.
 */
export function ViewToggle({
  view,
  onView,
  views = ['map', 'feed'],
}: {
  view: PhotosView;
  onView: (view: PhotosView) => void;
  views?: PhotosView[];
}) {
  const next = views[(views.indexOf(view) + 1) % views.length];
  const { colors } = useTheme();
  return (
    <LayoutAnimationConfig skipEntering>
      <Pressable
        onPress={() => onView(next)}
        accessibilityRole="button"
        accessibilityLabel={next === 'feed' ? 'Show as a feed' : next === 'grid' ? 'Show as a grid' : 'Show on the map'}
        hitSlop={12}
        style={({ pressed }) => ({ opacity: pressed ? 0.6 : 1 })}
      >
        {/* Keyed, so each switch turns the new icon in. */}
        <Animated.View key={view} entering={ICON_IN}>
          {next === 'feed' ? (
            <Icon ios="rectangle.grid.1x2" material="view_agenda" size={20} color={colors.onBoard} />
          ) : next === 'grid' ? (
            <Icon ios="square.grid.3x3" material="grid_view" size={20} color={colors.onBoard} />
          ) : (
            <Icon ios="photo.on.rectangle.angled" material="dashboard" size={20} color={colors.onBoard} />
          )}
        </Animated.View>
      </Pressable>
    </LayoutAnimationConfig>
  );
}
