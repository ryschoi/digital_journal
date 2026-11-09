import { Image } from "expo-image";
import * as Haptics from "expo-haptics";
import { BlurTargetView } from "expo-blur";
import { useEffect, useMemo, useRef, useState } from "react";
import {
  Linking,
  Pressable,
  StyleSheet,
  Text as RNText,
  View,
  type ViewInstance,
} from "react-native";
import Animated, {
  Extrapolation,
  FadeIn,
  FadeOut,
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
} from "react-native-reanimated";
import { scheduleOnUI } from "react-native-worklets";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { BOTTOM_SPACE, PAD, RADIUS } from "@/components/BoardHeader";
import { Text } from "@/components/ui";
import type { Post, SongPost } from "@/posts/types";
import { useTheme } from "@/theme/useTheme";

import { NoteBlur } from "./NoteBlur";
import { dateOf, SCRUB_ROOM, Scrubber, ScrubberShade } from "./Scrubber";

/** Each cover is the album art. */
const COVER = 160;
/** The faint edge drawn just inside each cover. */
const OUTLINE = 5;
/** How much further down the front cover (and the stacks with it) sits, past just below the middle. */
const COVERS_LOWER = 36;
/** How far to scroll to bring the next song to the front. */
const STEP = 80;
/** How far into the usual bottom room the scroll bar sits, as on the photo map. */
const SCRUB_LOWER = 8;
/**
 * Drawn like an isometric picture, without perspective: each cover stands
 * upright, turned to face the bottom-left corner (its top and bottom edges slope
 * down to the right, and it's narrowed as if seen at an angle). The covers line
 * up along an axis that rises to the top right at the same angle.
 */
const ANGLE = 30;
const TURN = Math.cos((ANGLE * Math.PI) / 180);
const AXIS = {
  x: Math.cos((ANGLE * Math.PI) / 180),
  y: -Math.sin((ANGLE * Math.PI) / 180),
};
/** The front song stands apart, this far along the axis from its neighbours; the rest are packed tight. */
const GAP = COVER * 0.75;
const PACKED = 14;
/** How many songs show on each side of the front one before the stacks fade out. */
const BEHIND = 14;
const BEFORE = 8;

/** How far along the axis a cover sits, `p` places from the front (negative: scrolled past, toward the bottom left). */
function along(p: number) {
  "worklet";
  const near = Math.min(Math.abs(p), 1);
  const far = Math.max(Math.abs(p) - 1, 0);
  return Math.sign(p) * (near * GAP + far * PACKED);
}

type Song = SongPost & Post;

function StackedCover({
  song,
  index,
  scroll,
  at,
  front,
  isFront,
  onPress,
}: {
  song: Song;
  index: number;
  scroll: SharedValue<number>;
  /** Which song is at the front, in songs (fractional mid-scroll). */
  at: SharedValue<number>;
  /** Where the front cover's top-left sits, in the stack's own space. */
  front: { x: number; y: number };
  isFront: boolean;
  onPress: () => void;
}) {
  const { colors, shadow } = useTheme();
  const style = useAnimatedStyle(() => {
    // How many places back this song is: 0 at the front, negative once it's been scrolled past.
    const p = index - at.value;
    const d = along(p);
    return {
      position: "absolute",
      left: 0,
      top: 0,
      opacity: interpolate(
        p,
        [-BEFORE - 2, -BEFORE, BEHIND, BEHIND + 2],
        [0, 1, 1, 0],
        Extrapolation.CLAMP,
      ),
      transform: [
        // The covers live inside the scroll view, so they're held still against it.
        { translateY: scroll.value + front.y + d * AXIS.y },
        { translateX: front.x + d * AXIS.x },
        { skewY: `${ANGLE}deg` },
        { scaleX: TURN },
      ],
    };
  });
  return (
    <Animated.View
      style={[style, { boxShadow: shadow.high, borderRadius: RADIUS }]}
    >
      <Pressable
        onPress={onPress}
        accessibilityRole="button"
        accessibilityLabel={
          isFront
            ? `${song.song.title}${song.song.artist ? `, ${song.song.artist}` : ""}`
            : undefined
        }
      >
        <View
          style={{
            width: COVER,
            height: COVER,
            borderRadius: RADIUS,
            overflow: "hidden",
            borderCurve: "continuous",
            backgroundColor: colors.widgetFill,
          }}
        >
          {song.song.artworkUrl ? (
            <Image
              source={{ uri: song.song.artworkUrl }}
              contentFit="cover"
              style={StyleSheet.absoluteFill}
              transition={150}
            />
          ) : null}
          <View
            pointerEvents="none"
            style={[
              StyleSheet.absoluteFill,
              {
                borderRadius: RADIUS,
                borderCurve: "continuous",
                borderWidth: OUTLINE,
                borderColor: colors.coverOutline,
              },
            ]}
          />
        </View>
      </Pressable>
    </Animated.View>
  );
}

/**
 * Every song posted, newest first, as covers standing in a row that
 * runs from the bottom left to the top right. The front song stands apart in
 * the middle; older ones are packed behind it, toward the top right, and ones
 * already scrolled past pile up toward the bottom left. Scroll to bring older
 * songs forward; tap the front one to open it in its app, or any other to bring it forward.
 */
export function SongStack({ posts }: { posts: Post[] }) {
  const { colors, space, type } = useTheme();
  const insets = useSafeAreaInsets();
  const [size, setSize] = useState<{ width: number; height: number } | null>(
    null,
  );

  // `posts` is newest first.
  const songs = useMemo(
    () => posts.filter((p): p is Song => p.kind === "song"),
    [posts],
  );

  const ref = useAnimatedRef<Animated.ScrollView>();
  const scroll = useSharedValue(0);
  const onScroll = useAnimatedScrollHandler((e) => {
    scroll.set(e.contentOffset.y);
  });
  // It opens scrolled to the bottom, so dragging down (the way the covers move) brings older songs forward.
  const end = (songs.length - 1) * STEP;
  const at = useDerivedValue(() => (end - scroll.value) / STEP);
  // Match where the list opens, before its first scroll event.
  useEffect(() => {
    scroll.set(end);
  }, [end, scroll]);

  // The song at the front, for its caption and so the covers already scrolled past don't take taps.
  const [frontIndex, setFrontIndex] = useState(0);
  // The front song's note shows two lines; if it's longer, tapping it shows all of it, with the covers blurred below it.
  const [noteOpen, setNoteOpen] = useState(false);
  const [noteLong, setNoteLong] = useState(false);
  // On Android, what the blur blurs.
  const blurTarget = useRef<ViewInstance>(null);
  function frontChanged(i: number) {
    setFrontIndex(i);
    setNoteOpen(false);
    void Haptics.selectionAsync();
  }
  useAnimatedReaction(
    () =>
      Math.min(
        Math.max(Math.round(at.value), 0),
        Math.max(songs.length - 1, 0),
      ),
    (i, prev) => {
      if (prev !== null && i !== prev) runOnJS(frontChanged)(i);
    },
  );

  function bringForward(i: number) {
    scheduleOnUI(() => {
      "worklet";
      scrollTo(ref, 0, end - i * STEP, true);
    });
  }

  // The scroll bar along the bottom, from the oldest song (left) to the newest (right). Dragging it moves the covers along, and
  // they settle on the nearest song once it's let go. Out of the way while a note's open.
  const along = useDerivedValue(() =>
    songs.length > 1
      ? 1 - Math.min(1, Math.max(0, at.value / (songs.length - 1)))
      : 1,
  );
  const scrubTo = (a: number) => {
    "worklet";
    scrollTo(ref, 0, end - (1 - a) * end, false);
  };
  const settle = () => {
    "worklet";
    scrollTo(ref, 0, end - Math.round(at.value) * STEP, true);
  };
  const scrubHidden = useDerivedValue(() => noteOpen);

  if (songs.length === 0) {
    return (
      <View style={{ flex: 1 }}>
        <Text
          style={{
            color: colors.onBoardMuted,
            textAlign: "center",
            paddingHorizontal: PAD,
            paddingTop: space[6],
          }}
        >
          Songs you post will stack up here.
        </Text>
      </View>
    );
  }

  // The front cover sits in the middle, with the stacks running off toward the corners on either side.
  const front = size
    ? {
        x: size.width / 2 - COVER / 2,
        y: size.height * 0.55 - COVER / 2 + COVERS_LOWER,
      }
    : { x: 0, y: 0 };
  const current = songs[Math.min(frontIndex, songs.length - 1)];

  return (
    <View style={{ flex: 1 }}>
      <View
        style={{
          flex: 1,
          marginBottom:
            insets.bottom +
            BOTTOM_SPACE +
            (songs.length > 1 ? SCRUB_ROOM + SCRUB_LOWER : 0),
        }}
        onLayout={(e) => setSize(e.nativeEvent.layout)}
      >
        {size ? (
          // On Android, the note's blur needs to know what's under it.
          <BlurTargetView ref={blurTarget} style={StyleSheet.absoluteFill}>
            <Animated.ScrollView
              ref={ref}
              // Remount when songs are added or removed, so it starts at the bottom again.
              key={songs.length}
              contentOffset={{ x: 0, y: end }}
              onScroll={onScroll}
              scrollEventThrottle={16}
              showsVerticalScrollIndicator={false}
              snapToInterval={STEP}
              decelerationRate="fast"
              contentContainerStyle={{
                height: size.height + (songs.length - 1) * STEP,
              }}
            >
              {/* Oldest first, so newer covers are drawn over the ones behind them. */}
              {songs
                .map((song, index) => ({ song, index }))
                .reverse()
                .map(({ song, index }) => (
                  <StackedCover
                    key={song.id}
                    song={song}
                    index={index}
                    scroll={scroll}
                    at={at}
                    front={front}
                    isFront={index === frontIndex}
                    onPress={() =>
                      index === frontIndex
                        ? void Linking.openURL(song.song.url)
                        : bringForward(index)
                    }
                  />
                ))}
            </Animated.ScrollView>
          </BlurTargetView>
        ) : null}

        {/* While the note's open, the covers blur, and a tap anywhere else closes it rather than reaching them. */}
        {noteOpen ? (
          <Animated.View
            entering={FadeIn.duration(200)}
            exiting={FadeOut.duration(200)}
            style={StyleSheet.absoluteFill}
          >
            <NoteBlur target={blurTarget} />
            <Pressable
              onPress={() => setNoteOpen(false)}
              accessibilityRole="button"
              accessibilityLabel="Close note"
              style={StyleSheet.absoluteFill}
            />
          </Animated.View>
        ) : null}

        {/* The front song's details and note, in the empty corner above the stack. */}
        <View
          pointerEvents="box-none"
          style={{
            position: "absolute",
            left: PAD,
            right: PAD,
            top: space[5],
            gap: 2,
          }}
        >
          <RNText
            numberOfLines={2}
            style={[type.widgetText, { color: colors.onBoard }]}
          >
            {current.song.title}
          </RNText>
          {current.song.artist ? (
            <RNText
              numberOfLines={1}
              style={[type.widgetCaption, { color: colors.onBoardMuted }]}
            >
              {current.song.artist}
            </RNText>
          ) : null}
          <RNText style={[type.widgetCaption, { color: colors.onBoardMuted }]}>
            {new Date(current.createdAt).toLocaleDateString(undefined, {
              weekday: "short",
              month: "short",
              day: "numeric",
            })}
          </RNText>
          {current.note?.trim() ? (
            // The note written with it, as under a post in the feed.
            <Pressable
              disabled={!noteLong}
              onPress={() => setNoteOpen((open) => !open)}
              accessibilityRole="button"
              accessibilityState={{ expanded: noteOpen }}
              style={{ marginTop: space[2] }}
            >
              <RNText
                numberOfLines={noteOpen ? undefined : 2}
                style={[type.postCaption, { color: colors.onBoard }]}
              >
                {current.note.trim()}
              </RNText>
              {/* The whole note, unseen, to tell whether it's longer than two lines. */}
              <RNText
                aria-hidden
                onTextLayout={(e) =>
                  setNoteLong(e.nativeEvent.lines.length > 2)
                }
                style={[
                  type.postCaption,
                  {
                    position: "absolute",
                    left: 0,
                    right: 0,
                    top: 0,
                    opacity: 0,
                  },
                ]}
                pointerEvents="none"
              >
                {current.note.trim()}
              </RNText>
            </Pressable>
          ) : null}
        </View>
      </View>

      {/* Around the scroll bar, from its date down, no covers show. */}
      {size && songs.length > 1 ? (
        <ScrubberShade bottom={insets.bottom + BOTTOM_SPACE - SCRUB_LOWER} />
      ) : null}
      {size && songs.length > 1 ? (
        <View
          style={{
            position: "absolute",
            left: PAD,
            right: PAD,
            bottom: insets.bottom + BOTTOM_SPACE - SCRUB_LOWER,
          }}
        >
          <Scrubber
            along={along}
            scrubTo={scrubTo}
            label={dateOf(current.createdAt)}
            width={size.width - PAD * 2}
            hidden={scrubHidden}
            onFinalize={settle}
          />
        </View>
      ) : null}
    </View>
  );
}
