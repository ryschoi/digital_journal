import { Image } from "expo-image";
import { useEffect, useId, useRef, useState, type ComponentProps, type ReactNode } from "react";
import {
  Pressable,
  StyleSheet,
  Text as RNText,
  View,
  type ScrollViewInstance,
  type ViewInstance,
} from "react-native";
import { GestureDetector, ScrollView, usePinchGesture } from "react-native-gesture-handler";
import Animated, { Easing, runOnJS, useAnimatedStyle, useSharedValue, withTiming, type SharedValue } from "react-native-reanimated";
import Svg, { Defs, LinearGradient, RadialGradient, Rect, Stop } from "react-native-svg";

import { RADIUS } from "@/components/BoardHeader";
import { dateOf } from "@/components/calendar/Scrubber";
import { usePagerGesture } from "@/components/home/pager";
import type { SongInfo } from "@/posts/song";
import {
  textOf,
  type Photo,
  type PhotoPost,
  type Post,
  type PostContent,
} from "@/posts/types";
import { useCoverTones } from "@/posts/useCoverTones";
import type { PreviewState } from "@/posts/usePreview";
import { DISABLED_OPACITY, MIN_TOUCH, PRESSED_OPACITY } from '@/theme/controls';

import { useTheme } from "@/theme/useTheme";

import { Icon } from "./Icon";
import { SoundBars } from "./SongChip";
import { usePhotoZoom, ZOOM_MOST, ZOOM_SETTLE } from "./PhotoZoom";
import { showActionSheet, type PostChoices } from "./postActions";
import { openLink } from "@/lib/openLink";
import { usePostMenu } from "./PostMenu";
import { fullUri } from "@/posts/thumbs";

/** The feed's mute, shown beside every song line in it: whether its previews are muted, and switching that. */
export type FeedMute = { muted: boolean; toggle: () => void };

/** Corners of song covers (Figma 92:190). Song cards use RADIUS. */
export const COVER_RADIUS = 12;
/** Corners of a post's photos: square. (The map's photos round off to this as they're zoomed in to show as their posts.) */
export const PHOTO_RADIUS = 0;

/** Photos are shown whole, at their own shape, as they are on the map (so one opened from there is the same in the feed). */
export const photoHeight = (photo: Photo, width: number) => (width * photo.height) / photo.width;

export const photoUri = fullUri;
const uri = photoUri;

/**
 * About how much of a photo post is above its photos in the feed (its song and where it was taken) and below them (dots,
 * caption, time), worked out without drawing it, to guess where its photo will be before it's drawn. Its numbers follow
 * PhotosTopline, Photos and PostCaption; the caption's lines are guessed from its length.
 */
export function aroundPhotosGuess(post: PhotoPost, width: number) {
  const topline = (post.song ? 16 : 0) + (post.location ? 14 : 0) + (post.song && post.location ? 6 : 0);
  const text = textOf(post);
  // Beside the ⋮, inside the caption's own padding, at about 6.4pt a letter.
  const perLine = Math.max(1, Math.floor((width - 30) / 6.4));
  const lines = text ? text.split("\n").reduce((n, line) => n + Math.max(1, Math.ceil(line.length / perLine)), 0) : 0;
  return {
    above: topline > 0 ? topline + 6 : 0,
    below: (post.photos.length > 1 ? 8 + 5 : 0) + 16 + (lines > 0 ? lines * 16 + 4 : 0) + 14,
  };
}

/** An animated style, for what's around a post's photos as they're brought on (see PostView's `rest`). */
type MovingStyle = ComponentProps<typeof Animated.View>["style"];
/** How far what's around a post's photos travels as it fades in: down into place above them, up into place below. */
const AROUND_DRIFT = 6;

/**
 * One photo's card. With `zoomKey`, it can be pinched to zoom: it grows from where it is, over everything (see
 * PhotoZoomProvider), and settles back when it's let go. `cardRef` is the card, to find where it is.
 */
function PhotoCard({
  photo,
  style,
  cardRef,
  onDisplay,
  zoomKey,
  children,
}: {
  photo: Photo;
  style: ComponentProps<typeof View>["style"];
  cardRef?: (card: ViewInstance | null) => void;
  onDisplay: () => void;
  zoomKey?: string;
  children?: ReactNode;
}) {
  const zoom = usePhotoZoom();
  const card = useRef<ViewInstance | null>(null);
  const setCard = (el: ViewInstance | null) => {
    card.current = el;
    cardRef?.(el);
  };
  // Without anywhere to zoom (or not zoomable), the pinch is off; these just stand in.
  const ownScale = useSharedValue(1);
  const ownTx = useSharedValue(0);
  const ownTy = useSharedValue(0);
  const ownFx = useSharedValue(0);
  const ownFy = useSharedValue(0);
  const scale = zoom?.scale ?? ownScale;
  const tx = zoom?.tx ?? ownTx;
  const ty = zoom?.ty ?? ownTy;
  const fx = zoom?.fx ?? ownFx;
  const fy = zoom?.fy ?? ownFy;
  const zoomable = zoom !== null && zoomKey !== undefined;
  const lift = () =>
    card.current?.measureInWindow((x, y, width, height) =>
      zoom?.show({ uri: uri(photo), frame: { x, y, width, height }, key: zoomKey ?? "" }),
    );
  const drop = () => zoom?.hide();
  const pinch = usePinchGesture({
    enabled: zoomable,
    onActivate: (e) => {
      "worklet";
      fx.set(e.focalX);
      fy.set(e.focalY);
      tx.set(0);
      ty.set(0);
      scale.set(1);
      runOnJS(lift)();
    },
    onUpdate: (e) => {
      "worklet";
      // Not smaller than it is; a little give past the most.
      scale.set(Math.max(1, e.scale > ZOOM_MOST ? ZOOM_MOST + (e.scale - ZOOM_MOST) * 0.3 : e.scale));
      tx.set(e.focalX - fx.value);
      ty.set(e.focalY - fy.value);
    },
    onDeactivate: () => {
      "worklet";
      tx.set(withTiming(0, ZOOM_SETTLE));
      ty.set(withTiming(0, ZOOM_SETTLE));
      scale.set(
        withTiming(1, ZOOM_SETTLE, (done) => {
          if (done) runOnJS(drop)();
        }),
      );
    },
  });
  const body = (
    // Hidden while its copy's over everything, or it'd show around the copy as that moves.
    <View ref={setCard} style={[style, zoomable && zoom.covered === zoomKey ? { opacity: 0 } : null]}>
      <Image
        source={{ uri: uri(photo) }}
        contentFit="cover"
        style={StyleSheet.absoluteFill}
        // Shown as soon as it's decoded, without fading in: one opened from the map is shown over the map's copy then,
        // and a fade would let the empty card show through. (Changing it once it's shown can leave it blank.)
        transition={0}
        onDisplay={onDisplay}
      />
      {children}
    </View>
  );
  return zoomable ? <GestureDetector gesture={pinch}>{body}</GestureDetector> : body;
}

/** Which of several photos to show; `n` counts asks, so asking for the same one again goes back to it. */
export type ShowPage = { page: number; n: number };

/** Room between photos as they're swiped past. */
const PHOTO_GAP = 8;

/** How tall photos are together: as tall as the tallest, each shown whole at its own shape in the middle of that. */
export const photosHeight = (photos: Photo[], width: number) => Math.max(...photos.map((p) => photoHeight(p, width)));

/**
 * One photo, or several to swipe through, each its own rounded card at its own
 * shape (as on the map), with dots for where you are. Their swipe blocks the pages',
 * so a sideways swipe moves the photos, not to the calendar. `overlay` draws
 * something over each photo (in the post sheet, its remove button). Several go to `showPage.page` (on opening, and each
 * time `showPage.n` changes), and `onPage` hears which is showing. `ref` is the photo showing (see PostView).
 */
export function Photos({
  photos,
  width,
  overlay,
  ref,
  showPage,
  onPage,
  dotsStyle,
  onShown,
  zoomId,
}: {
  photos: Photo[];
  width: number;
  overlay?: (index: number) => ReactNode;
  ref?: (photo: ViewInstance | null) => void;
  showPage?: ShowPage;
  onPage?: (page: number) => void;
  dotsStyle?: MovingStyle;
  /** Hears each photo's been drawn on screen (decoded, which takes a moment the first time), and that it's gone again. */
  onShown?: (page: number, shown: boolean) => void;
  /** Whose photos they are, if they can be pinched to zoom (see PhotoCard). */
  zoomId?: string;
}) {
  const { colors } = useTheme();
  const pagerGesture = usePagerGesture();
  const startPage = showPage?.page ?? 0;
  // Gone again with it.
  const shownTo = useRef(onShown);
  useEffect(() => {
    shownTo.current = onShown;
  });
  const count = photos.length;
  useEffect(
    () => () => {
      for (let i = 0; i < count; i++) shownTo.current?.(i, false);
    },
    [count],
  );
  const [scrolledTo, setPage] = useState(startPage);
  const scroller = useRef<ScrollViewInstance>(null);
  const step = width + PHOTO_GAP;
  // Asked again once it's open (opening the post again from the map, on another photo): scrolled there, which `onScroll` hears.
  const askedPage = showPage?.page;
  const asked = showPage?.n;
  useEffect(() => {
    if (asked !== undefined && askedPage !== undefined) scroller.current?.scrollTo({ x: askedPage * step, animated: false });
  }, [asked, askedPage, step]);
  // Still a photo after one's removed.
  const page = Math.min(scrolledTo, photos.length - 1);
  const height = photosHeight(photos, width);
  const card = {
    width,
    borderRadius: PHOTO_RADIUS,
    overflow: "hidden" as const,
    borderCurve: "continuous" as const,
    backgroundColor: colors.widgetFill,
  };
  if (photos.length === 1) {
    return (
      <PhotoCard
        photo={photos[0]}
        style={[card, { height }]}
        cardRef={ref}
        onDisplay={() => onShown?.(0, true)}
        zoomKey={zoomId ? `${zoomId}-0` : undefined}
      >
        {overlay?.(0)}
      </PhotoCard>
    );
  }
  return (
    <View style={{ gap: 8 }}>
      <ScrollView
        ref={scroller}
        horizontal
        snapToInterval={step}
        decelerationRate="fast"
        disableIntervalMomentum
        showsHorizontalScrollIndicator={false}
        block={pagerGesture ?? undefined}
        contentOffset={{ x: startPage * step, y: 0 }}
        onScroll={(e) => {
          const now = Math.round(e.nativeEvent.contentOffset.x / step);
          if (now === scrolledTo) return;
          setPage(now);
          onPage?.(now);
        }}
        scrollEventThrottle={64}
        // Exactly as tall as the photos: a ScrollView grows to fill what it's in otherwise, which (in the new post sheet)
        // pushed the dots away and laid the caption over the song.
        style={{ width, height, flexGrow: 0, flexShrink: 0 }}
        contentContainerStyle={{ gap: PHOTO_GAP, alignItems: "center" }}
      >
        {photos.map((p, i) => (
          <PhotoCard
            key={i}
            photo={p}
            style={[card, { height: photoHeight(p, width) }]}
            cardRef={i === page ? ref : undefined}
            onDisplay={() => onShown?.(i, true)}
            zoomKey={zoomId ? `${zoomId}-${i}` : undefined}
          >
            {overlay?.(i)}
          </PhotoCard>
        ))}
      </ScrollView>
      <Animated.View style={[{ flexDirection: "row", justifyContent: "center", gap: 5 }, dotsStyle]}>
        {photos.map((_, i) => (
          <View
            key={i}
            style={{
              width: 5,
              height: 5,
              borderRadius: 2.5,
              backgroundColor:
                i === page ? colors.onBoard : colors.onBoardMuted,
              opacity: i === page ? 1 : 0.5,
            }}
          />
        ))}
      </Animated.View>
    </View>
  );
}

/** How long a song card's colours take to come in, once its cover's been read. */
const TONES_IN_MS = 450;

/**
 * A song card's background, from its cover's main colours (see coverTones.ts): the main one all over, with the next two
 * glowing in from opposite corners, and a shade along the bottom so the title and artist read on any of them. Fades in over
 * the plain fill once they're read; at once, if they were read already.
 */
function CoverGlow({ tones }: { tones: string[] }) {
  const { colors } = useTheme();
  // Ids are page-wide in SVG, so each card's gradients get their own (without useId's colons, which `url(#…)` can't take).
  const id = useId().replace(/[^a-zA-Z0-9_-]/g, "");
  const [hadTones] = useState(tones.length > 0);
  const shown = useSharedValue(hadTones ? 1 : 0);
  const ready = tones.length > 0;
  useEffect(() => {
    if (ready) shown.set(withTiming(1, { duration: TONES_IN_MS, easing: Easing.inOut(Easing.sin) }));
  }, [ready, shown]);
  const fade = useAnimatedStyle(() => ({ opacity: shown.value }));
  if (!ready) return null;
  const [main, second = main, third = second] = tones;
  return (
    <Animated.View pointerEvents="none" style={[StyleSheet.absoluteFill, fade]}>
      <Svg width="100%" height="100%" viewBox="0 0 100 100" preserveAspectRatio="none">
        <Defs>
          <RadialGradient id={`${id}a`} cx="88" cy="8" r="80" gradientUnits="userSpaceOnUse">
            <Stop offset="0" stopColor={second} stopOpacity={1} />
            <Stop offset="1" stopColor={second} stopOpacity={0} />
          </RadialGradient>
          <RadialGradient id={`${id}b`} cx="8" cy="100" r="75" gradientUnits="userSpaceOnUse">
            <Stop offset="0" stopColor={third} stopOpacity={1} />
            <Stop offset="1" stopColor={third} stopOpacity={0} />
          </RadialGradient>
          {/* Clear over the cover, darkening under the words. */}
          <LinearGradient id={`${id}s`} x1="0" y1="0" x2="0" y2="1">
            <Stop offset="0.6" stopColor={colors.boardScrim} stopOpacity={0} />
            <Stop offset="1" stopColor={colors.boardScrim} stopOpacity={1} />
          </LinearGradient>
        </Defs>
        <Rect width="100" height="100" fill={main} />
        <Rect width="100" height="100" fill={`url(#${id}a)`} />
        <Rect width="100" height="100" fill={`url(#${id}b)`} />
        <Rect width="100" height="100" fill={`url(#${id}s)`} />
      </Svg>
    </Animated.View>
  );
}

/**
 * A song: a full-width cover, with its title and artist under it (Figma 92:192), on a background of the cover's own colours.
 * Tapping it opens it in its app; holding it does `onLongPress` (the post's menu in the feed, Remove Song in the post sheet).
 */
export function SongCard({
  song,
  onPress,
  onLongPress,
}: {
  song: SongInfo;
  onPress?: () => void;
  onLongPress?: () => void;
}) {
  const { colors, type } = useTheme();
  const tones = useCoverTones(song.artworkUrl);
  return (
    <Pressable
      onPress={onPress}
      onLongPress={onLongPress}
      delayLongPress={350}
      disabled={!onPress && !onLongPress}
      accessibilityRole={onPress ? "link" : undefined}
      accessibilityLabel={`${song.title}${song.artist ? `, ${song.artist}` : ""}`}
      style={({ pressed }) => ({
        gap: 12,
        padding: 6,
        borderRadius: RADIUS,
        borderCurve: "continuous",
        overflow: "hidden",
        backgroundColor: colors.widgetFill,
        opacity: pressed ? PRESSED_OPACITY : 1,
      })}
    >
      {/* Keyed by cover, so a new song's colours come in afresh. */}
      <CoverGlow key={song.artworkUrl} tones={tones} />
      <View
        style={{
          width: "100%",
          aspectRatio: 1,
          borderRadius: COVER_RADIUS,
          borderCurve: "continuous",
          overflow: "hidden",
          backgroundColor: colors.widgetFill,
        }}
      >
        {song.artworkUrl ? (
          <Image
            source={{ uri: song.artworkUrl }}
            contentFit="cover"
            style={StyleSheet.absoluteFill}
            transition={150}
          />
        ) : null}
      </View>
      <View style={{ flexShrink: 1, gap: 2, paddingBottom: 8, paddingLeft: 8 }}>
        <RNText numberOfLines={1} style={[type.widgetText, { color: colors.onBoard }]}>
          {song.title}
        </RNText>
        {/* The artist in see-through white rather than the board's grey, so it stays lighter than the colours behind it. */}
        {song.artist ? (
          <RNText numberOfLines={1} style={[type.widgetCaption, { color: colors.onBoard, opacity: 0.7 }]}>
            {song.artist}
          </RNText>
        ) : null}
      </View>
    </Pressable>
  );
}

/**
 * What sits above a post's caption: a song, or photos (with their song and where they were taken above), or a note's song.
 * A song takes the touch for itself, so it's handed `onLongPress` too. With `onMore`, a note's song has ⋮ beside it (the
 * note's words go under it, so that's the top of the post).
 */
export function PostMedia({
  post,
  width,
  onLongPress,
  onMore,
  photoRef,
  showPage,
  onPage,
  zoomId,
  aboveStyle,
  belowStyle,
  onPhotoShown,
  preview,
  mute,
}: {
  post: PostContent;
  width: number;
  onLongPress?: () => void;
  onMore?: () => void;
  photoRef?: (photo: ViewInstance | null) => void;
  showPage?: ShowPage;
  onPage?: (page: number) => void;
  /** Whose photos they are, if they can be pinched to zoom. */
  zoomId?: string;
  /** What's above and below a photo post's photos (see PostView's `rest`). */
  aboveStyle?: MovingStyle;
  belowStyle?: MovingStyle;
  /** See Photos' `onShown`. */
  onPhotoShown?: (page: number, shown: boolean) => void;
  /** How its song's preview is going, if it's the one playing (see usePreview). */
  preview?: PreviewState | null;
  /** In the feed: its mute, beside the song line. */
  mute?: FeedMute;
}) {
  if (post.kind === "song")
    return (
      <SongCard
        song={post.song}
        onPress={() => void openLink(post.song.url)}
        onLongPress={onLongPress}
      />
    );
  if (post.kind === "note")
    return post.song ? (
      <View style={{ paddingTop: 4, flexDirection: "row", alignItems: "center", gap: 20, paddingRight: 4 }}>
        <View style={{ flex: 1 }}>
          <PhotoSong song={post.song} onLongPress={onLongPress} preview={preview} mute={mute} />
        </View>
        {onMore ? <MoreButton onPress={onMore} /> : null}
      </View>
    ) : null;
  return (
    <View style={{ gap: 6 }}>
      {post.song || post.location ? (
        <Animated.View style={aboveStyle}>
          <PhotosTopline post={post} onLongPress={onLongPress} preview={preview} mute={mute} />
        </Animated.View>
      ) : null}
      <Photos ref={photoRef} photos={post.photos} width={width} showPage={showPage} onPage={onPage} dotsStyle={belowStyle} onShown={onPhotoShown} zoomId={zoomId} />
    </View>
  );
}

/** What's above a photo post's photos: its song, and where they were taken. Nothing, if it has neither. */
export function PhotosTopline({
  post,
  onLongPress,
  preview,
  mute,
}: {
  post: PhotoPost;
  onLongPress?: () => void;
  preview?: PreviewState | null;
  mute?: FeedMute;
}) {
  const { colors, type } = useTheme();
  if (!post.song && !post.location) return null;
  return (
    <View style={{ gap: 6 }}>
      {post.song ? <PhotoSong song={post.song} onLongPress={onLongPress} preview={preview} mute={mute} /> : null}
      {post.location ? (
        <View
          style={{
            flexDirection: "row",
            alignItems: "center",
            gap: 4,
            paddingHorizontal: 4,
          }}
        >
          <Icon
            ios="mappin.and.ellipse"
            material="location_on"
            size={12}
            color={colors.onBoardMuted}
          />
          <RNText
            numberOfLines={1}
            style={[
              type.postTime,
              { flexShrink: 1, color: colors.onBoardMuted },
            ]}
          >
            {post.location}
          </RNText>
        </View>
      ) : null}
    </View>
  );
}

/** The song with some photos: a small cover, then its title and artist on one line. Tapping it opens it in its app. */
export function PhotoSong({
  song,
  onLongPress,
  preview,
  mute,
}: {
  song: SongInfo;
  onLongPress?: () => void;
  preview?: PreviewState | null;
  /** With it, a speaker beside the song mutes or unmutes the feed (grayed out on a song with no preview to play). */
  mute?: FeedMute;
}) {
  const { colors, type } = useTheme();
  const words = [song.title, song.artist].filter(Boolean).join(" · ");
  const line = (
    <Pressable
      onPress={() => void openLink(song.url)}
      onLongPress={onLongPress}
      delayLongPress={350}
      accessibilityRole="link"
      accessibilityLabel={`Play ${words}`}
      hitSlop={{ top: 6, bottom: 6 }}
      style={({ pressed }) => ({
        flexDirection: "row",
        alignItems: "center",
        gap: 6,
        paddingHorizontal: 4,
        alignSelf: "flex-start",
        maxWidth: "100%",
        opacity: pressed ? PRESSED_OPACITY : 1,
      })}
    >
      {song.artworkUrl ? (
        <Image
          source={{ uri: song.artworkUrl }}
          contentFit="cover"
          style={{ width: 16, height: 16, borderRadius: 3, backgroundColor: colors.widgetFill }}
          transition={150}
        />
      ) : (
        <Icon ios="music.note" material="music_note" size={12} color={colors.onBoardMuted} />
      )}
      {/* Centred on the cover by its own line, with nothing extra above it (Android adds some by default). */}
      <RNText numberOfLines={1} style={[type.postTime, { flexShrink: 1, color: colors.onBoard, includeFontPadding: false, textAlignVertical: "center" }]}>
        {words}
      </RNText>
      {/* Whether its preview is playing (see usePreview): the sound bars, as in a new post, while it is; a slashed speaker for a song with none. */}
      {preview === 'playing' ? <SoundBars /> : null}
      {preview === 'none' && !mute ? <Icon ios="speaker.slash.fill" material="volume_off" size={12} color={colors.onBoardMuted} /> : null}
    </Pressable>
  );
  if (!mute) return line;
  // All the way to the right, past the song's words.
  return (
    <View style={{ flexDirection: "row", alignItems: "center", gap: 8 }}>
      <View style={{ flex: 1, alignItems: "flex-start" }}>{line}</View>
      <MuteButton mute={mute} preview={preview} />
    </View>
  );
}

/** How big the feed's mute is: a little bigger than the song's words, so it's easy to see and hit. */
const MUTE_ICON = 16;

/** The feed's mute: a bare speaker that mutes or unmutes its songs, grayed out on a song with no preview to play. */
export function MuteButton({ mute, preview }: { mute: FeedMute; preview?: PreviewState | null }) {
  const { colors } = useTheme();
  const none = preview === "none";
  const slop = (MIN_TOUCH - MUTE_ICON) / 2;
  return (
    <Pressable
      onPress={mute.toggle}
      disabled={none}
      accessibilityRole="button"
      accessibilityLabel={none ? "No preview for this song" : mute.muted ? "Unmute" : "Mute"}
      // Its touch reaches well past it, but not over a ⋮ beside it.
      hitSlop={{ top: slop, bottom: slop, left: 12, right: 4 }}
      style={({ pressed }) => ({ opacity: none ? DISABLED_OPACITY : pressed ? PRESSED_OPACITY : 1 })}
    >
      <Icon
        ios={mute.muted || none ? "speaker.slash.fill" : "speaker.wave.2.fill"}
        material={mute.muted || none ? "volume_off" : "volume_up"}
        size={MUTE_ICON}
        color={colors.onBoardMuted}
      />
    </Pressable>
  );
}

/** "4:50pm", as in the design, where the language uses am/pm; other languages keep their own format. */
export const timeOf = (at: number) =>
  new Date(at)
    .toLocaleTimeString(undefined, { hour: "numeric", minute: "2-digit" })
    .replace(/\s?([AP])M$/i, (_, m: string) => `${m.toLowerCase()}m`);

/** The day and time a post was posted, as under it: "Nov 20 · 3:11pm" (with the year, if it's not this year's). */
export const whenOf = (at: number) => `${dateOf(at)} · ${timeOf(at)}`;

/**
 * Under every post (Figma 92:162): the note written with it, if any, the time it was posted,
 * and ⋮ to edit or delete it (left out without `onMore`). It has 16pt of room above it built in, so the
 * song or photos sit right on top of it. A note post is just this, with its
 * words in grey rather than white (Figma 92:262). `lines` cuts the words off after that many lines;
 * `compact` sits it a little closer under what's above it; `flush` lines it up with its left edge, without the usual inset.
 * Without `time` (a post lifted for its menu) only the words show.
 */
export function PostCaption({
  text,
  time,
  muted,
  lines,
  compact,
  flush,
  onMore,
  mute,
  preview,
}: {
  text: string;
  time?: string;
  muted?: boolean;
  lines?: number;
  compact?: boolean;
  flush?: boolean;
  onMore?: () => void;
  /** A song post's mute, beside its ⋮ (see MuteButton), and how its preview is going. */
  mute?: FeedMute;
  preview?: PreviewState | null;
}) {
  const { colors, type } = useTheme();
  return (
    <View
      style={{
        flexDirection: "row",
        alignItems: "flex-start",
        gap: 20,
        paddingTop: compact ? 12 : 16,
        paddingLeft: flush ? 0 : 4,
        paddingRight: 4,
      }}
    >
      <View style={{ flex: 1, gap: 4 }}>
        {text ? (
          <RNText
            numberOfLines={lines}
            style={[
              type.postCaption,
              { color: muted ? colors.onBoardMuted : colors.onBoard },
            ]}
          >
            {text}
          </RNText>
        ) : null}
        {time ? (
          <RNText
            numberOfLines={1}
            style={[type.postTime, { color: colors.onBoardMuted }]}
          >
            {time}
          </RNText>
        ) : null}
      </View>
      {mute ? (
        // Level with each other, on the first line of the words.
        <View style={{ flexDirection: "row", alignItems: "center", gap: 20, height: type.postCaption.lineHeight }}>
          <MuteButton mute={mute} preview={preview} />
          {onMore ? <MoreButton onPress={onMore} /> : null}
        </View>
      ) : onMore ? (
        <MoreButton onPress={onMore} />
      ) : null}
    </View>
  );
}

/** A post's ⋮, for its menu as a sheet. */
export function MoreButton({ onPress, accessibilityLabel = "Post options" }: { onPress: () => void; accessibilityLabel?: string }) {
  return (
    <Pressable
      onPress={onPress}
      accessibilityRole="button"
      accessibilityLabel={accessibilityLabel}
      // The dots are tiny, so the tap area reaches well past them.
      hitSlop={{ top: 12, bottom: 12, left: 16, right: 16 }}
      style={({ pressed }) => ({ opacity: pressed ? PRESSED_OPACITY : 1 })}
    >
      <Image
        source={require("../../../assets/icons/kebab.svg")}
        style={{ width: 2, height: 10 }}
      />
    </Pressable>
  );
}

/**
 * A post in the feed: its song or photos, then its caption. Holding it opens its menu; ⋮ shows the same choices as a sheet.
 * `photoRef` is a photo post's photo showing, to find where it is on screen; several go to `showPage` (see Photos). `onPress` hears a
 * tap on the post, with the photo showing (and which it is) if it has photos; a song (its card, or the one above photos or a
 * note) and ⋮ keep their taps for themselves.
 */
export function PostView({
  post,
  width,
  choices,
  photoRef,
  showPage,
  onPress,
  rest,
  onPhotoShown,
  preview,
  mute,
}: {
  post: Post;
  width: number;
  choices: PostChoices;
  photoRef?: (photo: ViewInstance | null) => void;
  showPage?: ShowPage;
  /**
   * How much of everything but its photos shows, 0 to 1, while it's being brought on or taken off around them (opening it
   * from the map, or going back): what's above them settles down into place as it fades in, and what's below settles up.
   */
  rest?: SharedValue<number>;
  onPress?: (photo: ViewInstance | null, page: number) => void;
  /** See Photos' `onShown`. */
  onPhotoShown?: (page: number, shown: boolean) => void;
  /** How its song's preview is going, if it's the one playing in the feed (see usePreview). */
  preview?: PreviewState | null;
  /** The feed's mute, beside its song line. */
  mute?: FeedMute;
}) {
  const { ref, open, opened, menu } = usePostMenu(choices);
  // The photo showing, and which it is, for `onPress`, and for `photoRef` too.
  const photo = useRef<ViewInstance | null>(null);
  const page = useRef(showPage?.page ?? 0);
  const setPhoto = (el: ViewInstance | null) => {
    photo.current = el;
    photoRef?.(el);
  };
  const more = () => showActionSheet(choices);
  // Always set, even when it's not being brought on (fully shown then): an animated style that stops setting something
  // leaves it as it last was, so after going back to the map (when it's faded away) it would stay hidden.
  const aboveStyle = useAnimatedStyle(() => {
    const shown = rest ? rest.value : 1;
    return { opacity: shown, transform: [{ translateY: -(1 - shown) * AROUND_DRIFT }] };
  });
  const belowStyle = useAnimatedStyle(() => {
    const shown = rest ? rest.value : 1;
    return { opacity: shown, transform: [{ translateY: (1 - shown) * AROUND_DRIFT }] };
  });
  // A note with a song has its ⋮ up beside the song, at the top of the post, rather than beside its words.
  const moreOnSong = post.kind === "note" && post.song !== undefined;
  const body = (lifted: boolean) => (
    <>
      <PostMedia
        post={post}
        width={width}
        onLongPress={lifted ? undefined : open}
        onMore={moreOnSong ? more : undefined}
        photoRef={lifted ? undefined : setPhoto}
        showPage={showPage}
        onPage={lifted ? undefined : (now) => void (page.current = now)}
        aboveStyle={lifted ? undefined : aboveStyle}
        belowStyle={lifted ? undefined : belowStyle}
        onPhotoShown={lifted ? undefined : onPhotoShown}
        preview={lifted ? undefined : preview}
        mute={lifted ? undefined : mute}
        // Pinched to zoom in the feed, not in the copy lifted with its menu.
        zoomId={lifted ? undefined : post.id}
      />
      {/* Lifted, a song or photos show on their own; a note keeps its words, which are all it has. */}
      {lifted && post.kind !== "note" ? null : (
        <Animated.View style={lifted ? undefined : belowStyle}>
          <PostCaption
            text={textOf(post)}
            time={lifted ? undefined : whenOf(post.createdAt)}
            muted={post.kind === "note"}
            onMore={moreOnSong ? undefined : more}
            // A song post has no song line to put its mute beside, so it goes by its ⋮.
            mute={!lifted && post.kind === "song" ? mute : undefined}
            preview={!lifted && post.kind === "song" ? preview : undefined}
          />
        </Animated.View>
      )}
    </>
  );
  return (
    <>
      {/* Hidden while it's lifted, so only the copy above the blur shows. */}
      <Pressable
        ref={ref}
        onPress={onPress ? () => onPress(photo.current, page.current) : undefined}
        onLongPress={open}
        delayLongPress={350}
        style={{ opacity: opened ? 0 : 1 }}
      >
        {body(false)}
      </Pressable>
      {menu(<View>{body(true)}</View>)}
    </>
  );
}
