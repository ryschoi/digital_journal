import { Image } from "expo-image";
import * as Haptics from "expo-haptics";
import { BlurTargetView } from "expo-blur";
import { memo, useCallback, useMemo, useRef, useState } from "react";
import {
  Pressable,
  StyleSheet,
  Text as RNText,
  View,
  type ViewInstance,
} from "react-native";
import Animated, {
  Easing,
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
  useReducedMotion,
  useSharedValue,
  withTiming,
  type SharedValue,
} from "react-native-reanimated";
import { scheduleOnUI } from "react-native-worklets";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { BOTTOM_SPACE, PAD, RADIUS } from "@/components/BoardHeader";
import { GlassButton } from "@/components/feed/Glass";
import { KebabMenu } from "@/components/feed/KebabMenu";
import { useHome } from "@/components/home/Home";
import { Text } from "@/components/ui";
import { songsOf, type Post, type SongOf } from "@/posts/types";
import { usePreview } from "@/posts/usePreview";
import { useTheme } from "@/theme/useTheme";

import { NoteBlur } from "./NoteBlur";
import { openLink } from "@/lib/openLink";
import { dateOf, SCRUB_ROOM, Scrubber, ScrubberShade } from "./Scrubber";

/** Each cover is the album art. */
export const COVER = 160;
/** The faint edge drawn just inside each cover. */
export const OUTLINE = 5;
/** How much further down the front cover (and the stacks with it) sits, past just below the middle. */
export const COVERS_LOWER = 36;
/** How long a song's note takes to unroll to its full length, or back. */
const NOTE_MS = 280;
/** How far to scroll to bring the next song to the front. */
export const STEP = 80;
/** How far into the usual bottom room the scroll bar sits, as on the photo map. */
export const SCRUB_LOWER = 8;
/**
 * Drawn like an isometric picture, without perspective: each cover stands
 * upright, turned to face the bottom-left corner (its top and bottom edges slope
 * down to the right, and it's narrowed as if seen at an angle). The covers line
 * up along an axis that rises to the top right at the same angle.
 */
export const ANGLE = 30;
export const TURN = Math.cos((ANGLE * Math.PI) / 180);
export const AXIS = {
  x: Math.cos((ANGLE * Math.PI) / 180),
  y: -Math.sin((ANGLE * Math.PI) / 180),
};
/** The front song stands apart, this far along the axis from its neighbours; the rest are packed tight. */
export const GAP = COVER * 0.75;
export const PACKED = 14;
/** How many songs show on each side of the front one before the stacks fade out. */
export const BEHIND = 14;
/** Past songs run off the bottom left of the screen before they fade, so none visibly goes see-through. */
export const BEFORE = 14;

/** How far along the axis a cover sits, `p` places from the front (negative: scrolled past, toward the bottom left). */
export function along(p: number) {
  "worklet";
  const near = Math.min(Math.abs(p), 1);
  const far = Math.max(Math.abs(p) - 1, 0);
  return Math.sign(p) * (near * GAP + far * PACKED);
}

type Song = SongOf;

const StackedCover = memo(function StackedCover({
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
  /** Stable across renders, so a cover only re-renders when its own props change. */
  onPress: (index: number, url: string) => void;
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
        onPress={() => onPress(index, song.song.url)}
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
            // Solid, so covers behind never show through one that has no art yet.
            backgroundColor: colors.board,
          }}
        >
          <View
            pointerEvents="none"
            style={[StyleSheet.absoluteFill, { backgroundColor: colors.widgetFill }]}
          />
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
});

/**
 * Every song posted, newest first, as covers standing in a row that
 * runs from the bottom left to the top right. The front song stands apart in
 * the middle; older ones are packed behind it, toward the top right, and ones
 * already scrolled past pile up toward the bottom left. Scroll to bring older
 * songs forward; tap the front one to open it in its app, or any other to bring it forward.
 */
export const SongStack = memo(function SongStack({ posts, active = true }: { posts: Post[]; /** Whether this page is the one showing: the front song's preview only plays then. */ active?: boolean }) {
  const { colors, space, type } = useTheme();
  const insets = useSafeAreaInsets();
  const [size, setSize] = useState<{ width: number; height: number } | null>(
    null,
  );

  // `posts` is newest first.
  const songs = useMemo(() => songsOf(posts), [posts]);

  const ref = useAnimatedRef<Animated.ScrollView>();
  // It opens scrolled to the bottom, so dragging down (the way the covers move) brings older songs forward.
  const end = (songs.length - 1) * STEP;
  // Starts where the list opens, so the covers never disagree with it, even before its first scroll event.
  const scroll = useSharedValue(end);
  const onScroll = useAnimatedScrollHandler((e) => {
    scroll.set(e.contentOffset.y);
  });
  const at = useDerivedValue(() => (end - scroll.value) / STEP);

  // The song at the front, for its caption and so the covers already scrolled past don't take taps.
  const [frontIndex, setFrontIndex] = useState(0);
  // The front song's 30-second preview plays while this page shows, and loops until another comes to the front.
  const [muted, setMuted] = useState(false);
  const { openPost } = useHome();
  const { state: preview } = usePreview(songs[Math.min(frontIndex, songs.length - 1)]?.song ?? null, active && songs.length > 0, [], false, songs[Math.min(frontIndex, songs.length - 1)]?.id ?? null, true, muted);
  // The front song's note shows two lines; if it's longer, tapping it shows all of it, with the covers blurred below it.
  const [noteOpen, setNoteOpen] = useState(false);
  const [noteLong, setNoteLong] = useState(false);
  // While it opens, is open, or closes, the whole note is drawn, in a box whose height unrolls between two lines' and all of it.
  const [noteFull, setNoteFull] = useState(false);
  const noteShort = useSharedValue(0);
  const noteTall = useSharedValue(0);
  const noteHeight = useSharedValue(0);
  const noteOpenShown = useDerivedValue(() => noteOpen);
  const scrubHidden = noteOpenShown;
  const noteBox = useAnimatedStyle(() => ({ height: noteHeight.value, overflow: "hidden" }));
  const still = useReducedMotion();
  function openNote() {
    noteHeight.set(noteShort.value);
    setNoteFull(true);
    setNoteOpen(true);
    noteHeight.set(withTiming(noteTall.value, { duration: still ? 0 : NOTE_MS, easing: Easing.out(Easing.cubic) }));
  }
  function closeNote() {
    setNoteOpen(false);
    noteHeight.set(
      withTiming(noteShort.value, { duration: still ? 0 : NOTE_MS, easing: Easing.out(Easing.cubic) }, (done) => {
        if (done) runOnJS(setNoteFull)(false);
      }),
    );
  }
  // The mute button steps aside while the note's open, as the scroll bar does.
  const muteStyle = useAnimatedStyle(() => ({ opacity: withTiming(noteOpenShown.value ? 0 : 1, { duration: 150 }) }));
  // On Android, what the blur blurs.
  const blurTarget = useRef<ViewInstance>(null);
  function frontChanged(i: number) {
    setFrontIndex(i);
    setNoteOpen(false);
    setNoteFull(false);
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

  // Read through refs so the cover handlers never change, and swiping doesn't re-render every cover.
  const frontRef = useRef(frontIndex);
  frontRef.current = frontIndex;
  const endRef = useRef(end);
  endRef.current = end;
  const onCoverPress = useCallback(
    (index: number, url: string) => {
      if (index === frontRef.current) {
        void openLink(url);
        return;
      }
      const to = endRef.current - index * STEP;
      scheduleOnUI(() => {
        "worklet";
        scrollTo(ref, 0, to, true);
      });
    },
    [ref],
  );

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

  const front = useMemo(
    () =>
      size
        ? {
            x: size.width / 2 - COVER / 2,
            y: size.height * 0.55 - COVER / 2 + COVERS_LOWER,
          }
        : { x: 0, y: 0 },
    [size],
  );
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
          Loading...
        </Text>
      </View>
    );
  }

  // The front cover sits in the middle, with the stacks running off toward the corners on either side.
  // The room below the container, down to the bottom of the screen.
  const below = insets.bottom + BOTTOM_SPACE + (songs.length > 1 ? SCRUB_ROOM + SCRUB_LOWER : 0);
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
          // Reaches down past the container, to the bottom of the screen, so covers and their shadows fade out under the
          // scroll bar's shade instead of being cut off in a hard line where the container ends.
          <BlurTargetView
            ref={blurTarget}
            style={{
              position: "absolute",
              left: 0,
              right: 0,
              top: 0,
              bottom: -below,
            }}
          >
            <Animated.ScrollView
              ref={ref}
              contentOffset={{ x: 0, y: end }}
              // When songs are added or removed, go back to the bottom. Remounting here left the covers
              // out of step with the list, shifting the whole stack down.
              onContentSizeChange={() =>
                ref.current?.scrollTo({ x: 0, y: end, animated: false })
              }
              onScroll={onScroll}
              scrollEventThrottle={16}
              showsVerticalScrollIndicator={false}
              snapToInterval={STEP}
              decelerationRate="fast"
              contentContainerStyle={{
                height: size.height + below + (songs.length - 1) * STEP,
              }}
            >
              {/* Oldest first, so newer covers are drawn over the ones behind them. */}
              {/* Only those near the front are drawn: the rest are invisible, and a cover (with its image) for every song used enough memory to crash. */}
              {songs
                .map((song, index) => ({ song, index }))
                .filter(
                  ({ index }) =>
                    index >= frontIndex - BEFORE - 3 &&
                    index <= frontIndex + BEHIND + 3,
                )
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
                    onPress={onCoverPress}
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
            // Down to the bottom of the screen, like the covers, so the blur doesn't stop in a line where the container ends.
            style={{ position: "absolute", left: 0, right: 0, top: 0, bottom: -below }}
          >
            <NoteBlur target={blurTarget} />
            <Pressable
              onPress={closeNote}
              accessibilityRole="button"
              accessibilityLabel="Close note"
              style={StyleSheet.absoluteFill}
            />
          </Animated.View>
        ) : null}

        {/* Mute or unmute the preview of the front song; grayed out when it has none to play. */}
        <Animated.View
          pointerEvents={noteOpen ? "none" : "auto"}
          style={[{ position: "absolute", right: PAD, bottom: space[3] }, muteStyle]}
        >
          <GlassButton
            ios={muted ? "speaker.slash.fill" : "speaker.wave.2.fill"}
            material={muted ? "volume_off" : "volume_up"}
            accessibilityLabel={preview === "none" ? "No preview for this song" : muted ? "Unmute" : "Mute"}
            onPress={() => setMuted((m) => !m)}
            disabled={preview === "none"}
          />
        </Animated.View>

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
          <View style={{ flexDirection: "row", alignItems: "flex-start", gap: space[3] }}>
            <View style={{ flex: 1, gap: 2 }}>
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
            </View>
            {/* ⋮ beside the title, as on a post in the feed; on iOS its choices open in the system's pull-down menu. */}
            <View style={{ height: type.widgetText.lineHeight, justifyContent: "center" }}>
              <KebabMenu
                accessibilityLabel="Song options"
                actions={[
                  {
                    label: "Go to in feed",
                    systemImage: "scroll",
                    materialIcon: "list",
                    onPress: () => openPost(current.id),
                  },
                ]}
              />
            </View>
          </View>
          {current.note?.trim() ? (
            // The note written with it, as under a post in the feed.
            <Pressable
              disabled={!noteLong}
              onPress={noteOpen ? closeNote : openNote}
              accessibilityRole="button"
              accessibilityState={{ expanded: noteOpen }}
              // Kept in from the right, clear of the top of the song stack.
              style={{ marginTop: space[2], marginRight: space[7] }}
            >
              {noteFull ? (
                <Animated.View style={noteBox}>
                  <RNText style={[type.postCaption, { color: colors.onBoard }]}>{current.note.trim()}</RNText>
                </Animated.View>
              ) : (
                <RNText
                  numberOfLines={2}
                  onLayout={(e) => noteShort.set(e.nativeEvent.layout.height)}
                  style={[type.postCaption, { color: colors.onBoard }]}
                >
                  {current.note.trim()}
                </RNText>
              )}
              {/* The whole note, unseen, to tell whether it's longer than two lines, and how tall it is. */}
              <RNText
                aria-hidden
                onLayout={(e) => noteTall.set(e.nativeEvent.layout.height)}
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
});
