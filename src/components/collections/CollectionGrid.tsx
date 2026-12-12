import { router } from 'expo-router';
import * as Haptics from 'expo-haptics';
import { memo, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { ActionSheetIOS, Alert, Platform, Pressable, StyleSheet, Text as RNText, View } from 'react-native';
import Animated, {
  Extrapolation,
  interpolate,
  runOnJS,
  scrollTo,
  useAnimatedReaction,
  useAnimatedRef,
  useAnimatedScrollHandler,
  useAnimatedStyle,
  useDerivedValue,
  useSharedValue,
  type SharedValue,
} from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { scheduleOnUI } from 'react-native-worklets';

import { BOTTOM_SPACE, PAD, RADIUS } from '@/components/BoardHeader';
import { ANGLE, AXIS, BEFORE, BEHIND, COVER, COVERS_LOWER, OUTLINE, SCRUB_LOWER, STEP, TURN, along } from '@/components/calendar/SongStack';
import { SCRUB_ROOM, Scrubber, ScrubberShade } from '@/components/calendar/Scrubber';
import { createCollection, deleteCollection, renameCollection } from '@/posts/posts';
import type { Collection, Post } from '@/posts/types';
import { forgetCollection, rememberCollection } from '@/posts/usePosts';
import { useTheme } from '@/theme/useTheme';

import { Icon } from '../feed/Icon';
import { CollectionCover, postsIn } from './CollectionCover';
import { useNamePrompt } from './useNamePrompt';

/** Asks before deleting a collection (its posts stay). */
export function confirmDeleteCollection(name: string, onConfirm: () => void) {
  const message = 'The posts in it stay in your journal.';
  if (Platform.OS === 'web') {
    if (window.confirm(`Delete “${name}”? ${message}`)) onConfirm();
    return;
  }
  Alert.alert(`Delete “${name}”?`, message, [
    { text: 'Cancel', style: 'cancel' },
    { text: 'Delete', style: 'destructive', onPress: onConfirm },
  ]);
}

/** How far the floor shadow runs out in front of a cover, and how far it leans (degrees) toward the bottom left as it does. */
const GROUND = 34;
const GROUND_LEAN = 41;

/** How each premade collection's cover looks: a colour and a symbol of its own, since it has no picture chosen for it. */
const LOOKS: Record<string, { color: 'swatchBlue' | 'swatchPurple' | 'swatchOrange'; ios: 'calendar' | 'calendar.badge.clock' | 'sun.max.fill'; material: 'calendar_view_week' | 'calendar_month' | 'wb_sunny' }> = {
  'smart:past-week': { color: 'swatchBlue', ios: 'calendar', material: 'calendar_view_week' },
  'smart:past-month': { color: 'swatchPurple', ios: 'calendar.badge.clock', material: 'calendar_month' },
  'smart:morning': { color: 'swatchOrange', ios: 'sun.max.fill', material: 'wb_sunny' },
};

/** A premade collection's cover: flat colour with a big symbol and a small sparkle (it fills itself), not a photo from it. */
function PremadeCover({ id }: { id: string }) {
  const { colors } = useTheme();
  const look = LOOKS[id] ?? LOOKS['smart:past-week'];
  return (
    <View
      style={{
        width: COVER,
        height: COVER,
        alignItems: 'center',
        justifyContent: 'center',
        backgroundImage: `linear-gradient(135deg, ${colors[look.color]}, rgba(0,0,0,0.45))`,
      }}
    >
      <Icon ios={look.ios} material={look.material} size={60} color="rgba(255,255,255,0.92)" />
      <View style={{ position: 'absolute', top: 10, right: 10 }}>
        <Icon ios="sparkles" material="auto_awesome" size={16} color="rgba(255,255,255,0.8)" />
      </View>
    </View>
  );
}

const StackedCollection = memo(function StackedCollection({
  collection,
  posts,
  index,
  scroll,
  at,
  front,
  isFront,
  onPress,
  onLongPress,
}: {
  collection: Collection;
  posts: Post[];
  index: number;
  scroll: SharedValue<number>;
  /** Which collection is at the front, in collections (fractional mid-scroll). */
  at: SharedValue<number>;
  /** Where the front cover's top-left sits, in the stack's own space. */
  front: { x: number; y: number };
  isFront: boolean;
  onPress: (index: number, id: string) => void;
  onLongPress: (index: number) => void;
}) {
  const { colors, shadow } = useTheme();
  const style = useAnimatedStyle(() => {
    // How many places back this one is: 0 at the front, negative once it's been scrolled past.
    const p = index - at.value;
    const d = along(p);
    return {
      position: 'absolute',
      left: 0,
      top: 0,
      opacity: interpolate(p, [-BEFORE - 2, -BEFORE, BEHIND, BEHIND + 2], [0, 1, 1, 0], Extrapolation.CLAMP),
      transform: [{ translateY: scroll.value + front.y + d * AXIS.y }, { translateX: front.x + d * AXIS.x }, { skewY: `${ANGLE}deg` }, { scaleX: TURN }],
    };
  });
  return (
    <Animated.View style={[style, { boxShadow: shadow.high, borderRadius: RADIUS }]}>
      {/* The ground it stands on: its shadow on the floor, running out in front of it toward the bottom left, darkest where it touches. */}
      <View
        pointerEvents="none"
        style={{
          position: 'absolute',
          left: 0,
          top: COVER - 2,
          width: COVER,
          height: GROUND,
          transformOrigin: 'top',
          transform: [{ skewX: `${-GROUND_LEAN}deg` }],
          backgroundImage: 'linear-gradient(to bottom, rgba(0,0,0,0.38), rgba(0,0,0,0.12) 45%, rgba(0,0,0,0))',
        }}
      />
      <Pressable
        onPress={() => onPress(index, collection.id)}
        onLongPress={() => onLongPress(index)}
        delayLongPress={350}
        accessibilityRole="button"
        accessibilityLabel={isFront ? `${collection.name}, ${posts.length} ${posts.length === 1 ? 'item' : 'items'}` : undefined}
      >
        <View style={{ width: COVER, height: COVER, borderRadius: RADIUS, borderCurve: 'continuous', overflow: 'hidden', backgroundColor: colors.board }}>
          {collection.smart ? <PremadeCover id={collection.id} /> : <CollectionCover posts={posts} size={COVER} radius={RADIUS} cover={collection.cover} />}
          <View
            pointerEvents="none"
            style={[StyleSheet.absoluteFill, { borderRadius: RADIUS, borderCurve: 'continuous', borderWidth: OUTLINE, borderColor: colors.coverOutline }]}
          />
        </View>
      </Pressable>
    </Animated.View>
  );
});

/**
 * Your collections, laid out like the Songs page: each cover stands whole in a row that runs from the bottom left to the
 * top right, the front one apart in the middle and the rest packed behind it. Scroll to bring the next one forward; tap the
 * front one to open it (or any other to bring it forward); hold the front one to rename or delete it. Yours come first, then
 * the premade ones ("This past week"), which open the same but can't be changed. "New Collection" is in the top right.
 */
export function CollectionGrid({ collections, premade, posts }: { collections: Collection[]; premade: Collection[]; posts: Post[] }) {
  const { colors, space, type } = useTheme();
  const insets = useSafeAreaInsets();
  const [size, setSize] = useState<{ width: number; height: number } | null>(null);
  const byId = useMemo(() => new Map(posts.map((p) => [p.id, p])), [posts]);
  const { ask, prompt } = useNamePrompt();
  // Yours, or the premade ones: one group at a time, so which is which is never in doubt.
  const [group, setGroup] = useState<'yours' | 'premade'>('yours');
  const all = group === 'yours' ? collections : premade;
  const inEach = useMemo(() => all.map((c) => postsIn(c, byId)), [all, byId]);

  const open = (id: string) => router.push({ pathname: '/collection/[id]', params: { id } });
  // Once it's made, it opens, ready for posts to be added to it. It's put in the shared journal first, so its screen finds
  // it straight away rather than waiting for the reload.
  const newCollection = () =>
    ask({
      title: 'New Collection',
      initial: '',
      done: 'Add',
      then: (name) =>
        void createCollection(name).then((c) => {
          rememberCollection(c);
          open(c.id);
        }),
    });
  const manage = (c: Collection) => {
    const rename = () => ask({ title: 'Rename Collection', initial: c.name, done: 'Save', then: (name) => void renameCollection(c.id, name) });
    const remove = () => confirmDeleteCollection(c.name, () => void deleteCollection(c.id).then(() => forgetCollection(c.id)));
    if (Platform.OS === 'ios') {
      ActionSheetIOS.showActionSheetWithOptions({ title: c.name, options: ['Rename', 'Delete', 'Cancel'], destructiveButtonIndex: 1, cancelButtonIndex: 2 }, (i) => {
        if (i === 0) rename();
        if (i === 1) remove();
      });
      return;
    }
    Alert.alert(c.name, undefined, [
      { text: 'Rename', onPress: rename },
      { text: 'Delete', style: 'destructive', onPress: remove },
      { text: 'Cancel', style: 'cancel' },
    ]);
  };

  const ref = useAnimatedRef<Animated.ScrollView>();
  // It opens scrolled to the bottom, so dragging down (the way the covers move) brings later ones forward.
  const end = Math.max(all.length - 1, 0) * STEP;
  const scroll = useSharedValue(end);
  const onScroll = useAnimatedScrollHandler((e) => {
    scroll.set(e.contentOffset.y);
  });
  const at = useDerivedValue(() => (end - scroll.value) / STEP);

  const [frontIndex, setFrontIndex] = useState(0);
  // Switching group starts at the front of the other one.
  const switchGroup = (g: 'yours' | 'premade') => {
    if (g === group) return;
    const to = Math.max((g === 'yours' ? collections : premade).length - 1, 0) * STEP;
    setGroup(g);
    setFrontIndex(0);
    scroll.set(to);
    ref.current?.scrollTo({ x: 0, y: to, animated: false });
  };
  const frontChanged = (i: number) => {
    setFrontIndex(i);
    void Haptics.selectionAsync();
  };
  useAnimatedReaction(
    () => Math.min(Math.max(Math.round(at.value), 0), Math.max(all.length - 1, 0)),
    (i, prev) => {
      if (prev !== null && i !== prev) runOnJS(frontChanged)(i);
    },
  );

  // Read through refs so the cover handlers never change, and swiping doesn't re-render every cover.
  const frontRef = useRef(frontIndex);
  const endRef = useRef(end);
  const allRef = useRef(all);
  const manageRef = useRef(manage);
  useEffect(() => {
    frontRef.current = frontIndex;
    endRef.current = end;
    allRef.current = all;
    manageRef.current = manage;
  });
  const onCoverPress = useCallback(
    (index: number, id: string) => {
      if (index === frontRef.current) {
        router.push({ pathname: '/collection/[id]', params: { id } });
        return;
      }
      const to = endRef.current - index * STEP;
      scheduleOnUI(() => {
        'worklet';
        scrollTo(ref, 0, to, true);
      });
    },
    [ref],
  );
  const onCoverHold = useCallback((index: number) => {
    const c = allRef.current[index];
    if (index === frontRef.current && c && !c.smart) manageRef.current(c);
  }, []);

  // The scroll bar along the bottom, from the last collection (left) to the first (right).
  const alongBar = useDerivedValue(() => (all.length > 1 ? 1 - Math.min(1, Math.max(0, at.value / (all.length - 1))) : 1));
  const scrubTo = (a: number) => {
    'worklet';
    scrollTo(ref, 0, end - (1 - a) * end, false);
  };
  const settle = () => {
    'worklet';
    scrollTo(ref, 0, end - Math.round(at.value) * STEP, true);
  };
  const scrubHidden = useDerivedValue(() => false);

  const front = useMemo(() => (size ? { x: size.width / 2 - COVER / 2, y: size.height * 0.55 - COVER / 2 + COVERS_LOWER } : { x: 0, y: 0 }), [size]);
  const below = insets.bottom + BOTTOM_SPACE + (all.length > 1 ? SCRUB_ROOM + SCRUB_LOWER : 0);
  const current = all[Math.min(frontIndex, all.length - 1)];
  const count = current ? inEach[Math.min(frontIndex, all.length - 1)].length : 0;

  return (
    <View style={{ flex: 1 }}>
      <View style={{ flex: 1, marginBottom: below }} onLayout={(e) => setSize(e.nativeEvent.layout)}>
        {size && all.length > 0 ? (
          <View style={{ position: 'absolute', left: 0, right: 0, top: 0, bottom: -below }}>
            <Animated.ScrollView
              ref={ref}
              contentOffset={{ x: 0, y: end }}
              // When collections are added or removed, go back to the bottom.
              onContentSizeChange={() => ref.current?.scrollTo({ x: 0, y: end, animated: false })}
              onScroll={onScroll}
              scrollEventThrottle={16}
              showsVerticalScrollIndicator={false}
              snapToInterval={STEP}
              decelerationRate="fast"
              contentContainerStyle={{ height: size.height + below + (all.length - 1) * STEP }}
            >
              {/* Last first, so earlier covers are drawn over the ones behind them; only those near the front are drawn. */}
              {all
                .map((collection, index) => ({ collection, index }))
                .filter(({ index }) => index >= frontIndex - BEFORE - 3 && index <= frontIndex + BEHIND + 3)
                .reverse()
                .map(({ collection, index }) => (
                  <StackedCollection
                    key={collection.id}
                    collection={collection}
                    posts={inEach[index]}
                    index={index}
                    scroll={scroll}
                    at={at}
                    front={front}
                    isFront={index === frontIndex}
                    onPress={onCoverPress}
                    onLongPress={onCoverHold}
                  />
                ))}
            </Animated.ScrollView>
          </View>
        ) : null}

        {all.length === 0 ? (
          <RNText style={[type.widgetCaption, { color: colors.onBoardMuted, position: 'absolute', left: PAD, right: PAD, top: '50%', textAlign: 'center' }]}>
            {group === 'yours' ? 'No collections yet.' : 'Premade collections show up once you have posts that fit them.'}
          </RNText>
        ) : null}

        {/* The front collection's name and size, in the empty corner above the stack. */}
        <View pointerEvents="box-none" style={{ position: 'absolute', left: PAD, right: PAD, top: space[2], alignItems: 'center' }}>
          <View style={{ flexDirection: 'row', gap: 4, padding: 3, borderRadius: 14, borderCurve: 'continuous', backgroundColor: colors.widgetFill }}>
            {(['yours', 'premade'] as const).map((g) => {
              const on = g === group;
              return (
                <Pressable
                  key={g}
                  onPress={() => switchGroup(g)}
                  accessibilityRole="button"
                  accessibilityState={{ selected: on }}
                  style={{ paddingVertical: 6, paddingHorizontal: space[4], borderRadius: 11, borderCurve: 'continuous', backgroundColor: on ? colors.coverOutline : 'transparent' }}
                >
                  <RNText style={[type.widgetCaption, { color: colors.onBoard, opacity: on ? 1 : 0.6 }]}>{g === 'yours' ? 'Yours' : 'Premade'}</RNText>
                </Pressable>
              );
            })}
          </View>
        </View>
        <View pointerEvents="box-none" style={{ position: 'absolute', left: PAD, right: PAD, top: space[2] + 52, flexDirection: 'row', justifyContent: 'space-between', gap: space[4] }}>
          <View style={{ flex: 1, gap: 2 }}>
            {current ? (
              <>
                <RNText numberOfLines={2} style={[type.widgetText, { color: colors.onBoard }]}>
                  {current.name}
                </RNText>
                <RNText style={[type.widgetCaption, { color: colors.onBoardMuted }]}>
                  {count} {count === 1 ? 'item' : 'items'}
                </RNText>
              </>
            ) : null}
          </View>
          {group === 'yours' ? (
          <Pressable
            onPress={newCollection}
            accessibilityRole="button"
            accessibilityLabel="New collection"
            hitSlop={8}
            style={({ pressed }) => ({ flexDirection: 'row', alignItems: 'center', gap: space[1], opacity: pressed ? 0.7 : 1 })}
          >
            <Icon ios="plus" material="add" size={16} color={colors.onBoardMuted} />
            <RNText style={[type.widgetCaption, { color: colors.onBoardMuted }]}>New Collection</RNText>
          </Pressable>
          ) : null}
        </View>
      </View>

      {/* Around the scroll bar, from its label down, no covers show. */}
      {size && all.length > 1 ? <ScrubberShade bottom={insets.bottom + BOTTOM_SPACE - SCRUB_LOWER} /> : null}
      {size && all.length > 1 ? (
        <View style={{ position: 'absolute', left: PAD, right: PAD, bottom: insets.bottom + BOTTOM_SPACE - SCRUB_LOWER }}>
          <Scrubber along={alongBar} scrubTo={scrubTo} label={current?.name ?? ''} width={size.width - PAD * 2} hidden={scrubHidden} onFinalize={settle} />
        </View>
      ) : null}
      {prompt}
    </View>
  );
}
