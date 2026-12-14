import { useContext } from 'react';
import { Pressable, Text as RNText, View } from 'react-native';
import Animated, { Easing, Keyframe, LayoutAnimationConfig } from 'react-native-reanimated';

import { BoardHeader, useHeaderHeight } from '@/components/BoardHeader';
import { READABLE, TopBlur } from '@/components/TopBlur';
import { PagerContext, PageSwipe } from '@/components/home/pager';
import { SettingsButton } from '@/components/calendar/SettingsButton';
import { GlassButton } from '@/components/feed/Glass';
import { Icon } from '@/components/feed/Icon';
import type { PhotosView } from '@/components/feed/MapFeed';
import { BUTTON_SIZE, hitSlopFor, ICON_SIZE, PRESSED_OPACITY, TEXT_HIT_SLOP } from '@/theme/controls';
import { useTheme } from '@/theme/useTheme';

/** The Posts page, the first. */
const PHOTOS = 0;
/** The view button's new icon turns in as the Posts page switches, in step with it. */
const ICON_IN = new Keyframe({
  0: { opacity: 0, transform: [{ rotate: '-90deg' }, { scale: 0.6 }] },
  100: { opacity: 1, transform: [{ rotate: '0deg' }, { scale: 1 }], easing: Easing.out(Easing.back(1.6)) },
}).duration(320);
/** How far either side of the header's bottom edge its blur fades out over. */
const BLUR_BELOW = 20;

/**
 * The names of the pages along the top: Posts, Collections, Songs, the one you're
 * on (`page`) brightest. Tap one to go to it, or swipe along it to turn the pages, even from the photo map, which keeps sideways drags for itself. It
 * stays put while the pages move under it. On the Posts page, a bare button on the right switches it between the grid and the
 * feed (`view`, `onView`), left of the profile button.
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
                  hitSlop={TEXT_HIT_SLOP}
                  style={({ pressed }) => ({ flexDirection: 'row', gap: 4, opacity: pressed ? PRESSED_OPACITY : 1 })}
                >
                  {t.title(i === page ? colors.onBoard : colors.onBoardMuted)}
                </Pressable>
              ))}
            </View>
          }
          right={
            page === PHOTOS ? (
              <View style={{ flexDirection: 'row', alignItems: 'center', gap: space[3] }}>
                <ViewToggle view={view} onView={onView} views={['grid', 'feed']} bare />
                <SettingsButton />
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
 * the other: its icon is the next one's, in a glass circle like the header's other buttons (or on its own, `bare`, as on the Posts
 * page and in collections), and turns in on each switch, but not as the button appears.
 */
export function ViewToggle({
  view,
  onView,
  views = ['map', 'feed'],
  bare = false,
}: {
  view: PhotosView;
  onView: (view: PhotosView) => void;
  views?: PhotosView[];
  bare?: boolean;
}) {
  const next = views[(views.indexOf(view) + 1) % views.length];
  const { colors } = useTheme();
  // With no circle round it, the icon's drawn bigger, to hold its own beside the header's glass buttons.
  const iconSize = bare ? ICON_SIZE.bare : ICON_SIZE.regular;
  const iconWeight = bare ? 'regular' : 'semibold';
  const accessibilityLabel = next === 'feed' ? 'Show as a feed' : next === 'grid' ? 'Show as a grid' : 'Show on the map';
  // Keyed, so each switch turns the new icon in.
  const icon = (
    <Animated.View key={view} entering={ICON_IN}>
      {next === 'feed' ? (
        <Icon ios="scroll" material="list" size={iconSize} weight={iconWeight} color={colors.onBoard} />
      ) : next === 'grid' ? (
        <Icon ios="square.grid.3x3" material="grid_view" size={iconSize} weight={iconWeight} color={colors.onBoard} />
      ) : (
        <Icon ios="photo.on.rectangle.angled" material="dashboard" size={iconSize} weight={iconWeight} color={colors.onBoard} />
      )}
    </Animated.View>
  );
  return (
    <LayoutAnimationConfig skipEntering>
      {bare ? (
        // The glass button's footprint, without the glass, so the header doesn't shift.
        <Pressable
          onPress={() => onView(next)}
          accessibilityRole="button"
          accessibilityLabel={accessibilityLabel}
          hitSlop={hitSlopFor(BUTTON_SIZE.regular)}
          style={({ pressed }) => ({
            width: BUTTON_SIZE.regular,
            height: BUTTON_SIZE.regular,
            alignItems: 'center',
            justifyContent: 'center',
            opacity: pressed ? PRESSED_OPACITY : 1,
          })}
        >
          {icon}
        </Pressable>
      ) : (
        <GlassButton onPress={() => onView(next)} accessibilityLabel={accessibilityLabel}>
          {icon}
        </GlassButton>
      )}
    </LayoutAnimationConfig>
  );
}
