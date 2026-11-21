import { Image } from "expo-image";
import { useRef, useState, type ReactNode, type Ref } from "react";
import {
  Linking,
  Pressable,
  StyleSheet,
  Text as RNText,
  View,
  type ViewInstance,
} from "react-native";
import { ScrollView } from "react-native-gesture-handler";

import { RADIUS } from "@/components/BoardHeader";
import { usePagerGesture } from "@/components/home/pager";
import type { SongInfo } from "@/posts/song";
import {
  textOf,
  type Photo,
  type PhotoPost,
  type Post,
  type PostContent,
  type SongSize,
} from "@/posts/types";
import { useTheme } from "@/theme/useTheme";

import { Icon } from "./Icon";
import { showActionSheet, type PostChoices } from "./postActions";
import { usePostMenu } from "./PostMenu";

/** Corners of photos and song covers (Figma 92:172, 92:190). Song cards use RADIUS. */
export const COVER_RADIUS = 12;

/** Photos are shown whole, at their own shape, as they are on the map (so one opened from there is the same in the feed). */
export const photoHeight = (photo: Photo, width: number) => (width * photo.height) / photo.width;

export const photoUri = (p: Photo) => `data:image/jpeg;base64,${p.jpeg}`;
const uri = photoUri;

/** Room between photos as they're swiped past. */
const PHOTO_GAP = 8;

/**
 * One photo, or several to swipe through, each its own rounded card at the
 * first one's shape, with dots for where you are. Their swipe blocks the pages',
 * so a sideways swipe moves the photos, not to the calendar. `overlay` draws
 * something over each photo (in the post sheet, its remove button). `ref` is the first photo's top left (see PostView).
 */
export function Photos({ photos, width, overlay, ref }: { photos: Photo[]; width: number; overlay?: (index: number) => ReactNode; ref?: Ref<ViewInstance> }) {
  const { colors } = useTheme();
  const pagerGesture = usePagerGesture();
  const [scrolledTo, setPage] = useState(0);
  // Still a photo after one's removed.
  const page = Math.min(scrolledTo, photos.length - 1);
  const height = photoHeight(photos[0], width);
  const card = {
    width,
    height,
    borderRadius: COVER_RADIUS,
    overflow: "hidden" as const,
    borderCurve: "continuous" as const,
    backgroundColor: colors.widgetFill,
  };
  if (photos.length === 1) {
    return (
      <View ref={ref} style={card}>
        <Image
          source={{ uri: uri(photos[0]) }}
          contentFit="cover"
          style={StyleSheet.absoluteFill}
          transition={150}
        />
        {overlay?.(0)}
      </View>
    );
  }
  const step = width + PHOTO_GAP;
  return (
    <View ref={ref} style={{ gap: 8 }}>
      <ScrollView
        horizontal
        snapToInterval={step}
        decelerationRate="fast"
        disableIntervalMomentum
        showsHorizontalScrollIndicator={false}
        block={pagerGesture ?? undefined}
        onScroll={(e) =>
          setPage(Math.round(e.nativeEvent.contentOffset.x / step))
        }
        scrollEventThrottle={64}
        // Exactly as tall as the photos: a ScrollView grows to fill what it's in otherwise, which (in the new post sheet)
        // pushed the dots away and laid the caption over the song.
        style={{ width, height, flexGrow: 0, flexShrink: 0 }}
        contentContainerStyle={{ gap: PHOTO_GAP }}
      >
        {photos.map((p, i) => (
          <View key={i} style={card}>
            <Image
              source={{ uri: uri(p) }}
              contentFit="cover"
              style={StyleSheet.absoluteFill}
              transition={150}
            />
            {overlay?.(i)}
          </View>
        ))}
      </ScrollView>
      <View style={{ flexDirection: "row", justifyContent: "center", gap: 5 }}>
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
      </View>
    </View>
  );
}

/**
 * A song: its cover, title and artist (Figma 92:190, 92:192). `default` puts a
 * small cover beside the words; `large` puts a full-width cover above them.
 * Tapping it opens it in its app; holding it does `onLongPress` (the post's menu, in the feed).
 */
export function SongCard({
  song,
  size = "default",
  onPress,
  onLongPress,
}: {
  song: SongInfo;
  size?: SongSize;
  onPress?: () => void;
  onLongPress?: () => void;
}) {
  const { colors, type } = useTheme();
  const large = size === "large";
  return (
    <Pressable
      onPress={onPress}
      onLongPress={onLongPress}
      delayLongPress={350}
      disabled={!onPress}
      accessibilityRole={onPress ? "link" : undefined}
      accessibilityLabel={`${song.title}${song.artist ? `, ${song.artist}` : ""}`}
      style={({ pressed }) => ({
        flexDirection: large ? "column" : "row",
        alignItems: large ? "stretch" : "flex-end",
        gap: 12,
        padding: 6,
        paddingRight: large ? 6 : 10,
        borderRadius: RADIUS,
        borderCurve: "continuous",
        backgroundColor: colors.widgetFill,
        opacity: pressed ? 0.7 : 1,
      })}
    >
      <View
        style={[
          large
            ? { width: "100%", aspectRatio: 1 }
            : { width: 108, height: 108 },
          {
            borderRadius: COVER_RADIUS,
            borderCurve: "continuous",
            overflow: "hidden",
            backgroundColor: colors.widgetFill,
          },
        ]}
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
      <View
        style={{
          flexShrink: 1,
          gap: 2,
          paddingBottom: 8,
          paddingLeft: large ? 8 : 0,
        }}
      >
        <RNText
          numberOfLines={1}
          style={[type.widgetText, { color: colors.onBoard }]}
        >
          {song.title}
        </RNText>
        {song.artist ? (
          <RNText
            numberOfLines={1}
            style={[type.widgetCaption, { color: colors.onBoardMuted }]}
          >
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
}: {
  post: PostContent;
  width: number;
  onLongPress?: () => void;
  onMore?: () => void;
  photoRef?: Ref<ViewInstance>;
}) {
  if (post.kind === "song")
    return (
      <SongCard
        song={post.song}
        size={post.size}
        onPress={() => void Linking.openURL(post.song.url)}
        onLongPress={onLongPress}
      />
    );
  if (post.kind === "note")
    return post.song ? (
      <View style={{ paddingTop: 4, flexDirection: "row", alignItems: "center", gap: 20, paddingRight: 4 }}>
        <View style={{ flex: 1 }}>
          <PhotoSong song={post.song} onLongPress={onLongPress} />
        </View>
        {onMore ? <MoreButton onPress={onMore} /> : null}
      </View>
    ) : null;
  return (
    <View style={{ gap: 6 }}>
      <PhotosTopline post={post} onLongPress={onLongPress} />
      <Photos ref={photoRef} photos={post.photos} width={width} />
    </View>
  );
}

/** What's above a photo post's photos: its song, and where they were taken. Nothing, if it has neither. */
export function PhotosTopline({ post, onLongPress }: { post: PhotoPost; onLongPress?: () => void }) {
  const { colors, type } = useTheme();
  if (!post.song && !post.location) return null;
  return (
    <View style={{ gap: 6 }}>
      {post.song ? <PhotoSong song={post.song} onLongPress={onLongPress} /> : null}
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
export function PhotoSong({ song, onLongPress }: { song: SongInfo; onLongPress?: () => void }) {
  const { colors, type } = useTheme();
  const words = [song.title, song.artist].filter(Boolean).join(" · ");
  return (
    <Pressable
      onPress={() => void Linking.openURL(song.url)}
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
        opacity: pressed ? 0.6 : 1,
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
    </Pressable>
  );
}

/** "4:50pm", as in the design, where the language uses am/pm; other languages keep their own format. */
export const timeOf = (at: number) =>
  new Date(at)
    .toLocaleTimeString(undefined, { hour: "numeric", minute: "2-digit" })
    .replace(/\s?([AP])M$/i, (_, m: string) => `${m.toLowerCase()}m`);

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
}: {
  text: string;
  time?: string;
  muted?: boolean;
  lines?: number;
  compact?: boolean;
  flush?: boolean;
  onMore?: () => void;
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
      {onMore ? <MoreButton onPress={onMore} /> : null}
    </View>
  );
}

/** A post's ⋮, for its menu as a sheet. */
function MoreButton({ onPress }: { onPress: () => void }) {
  return (
    <Pressable
      onPress={onPress}
      accessibilityRole="button"
      accessibilityLabel="Post options"
      // The dots are tiny, so the tap area reaches well past them.
      hitSlop={{ top: 12, bottom: 12, left: 16, right: 16 }}
      style={({ pressed }) => ({ opacity: pressed ? 0.5 : 1 })}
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
 * `photoRef` is a photo post's first photo, to find where it is on screen. `onPress` hears a tap on the post, with its
 * first photo if it has one; a song (its card, or the one above photos or a note) and ⋮ keep their taps for themselves.
 */
export function PostView({
  post,
  width,
  choices,
  photoRef,
  onPress,
}: {
  post: Post;
  width: number;
  choices: PostChoices;
  photoRef?: (photo: ViewInstance | null) => void;
  onPress?: (photo: ViewInstance | null) => void;
}) {
  const { ref, open, opened, menu } = usePostMenu(choices);
  // Its first photo, for `onPress`, and for `photoRef` too.
  const photo = useRef<ViewInstance | null>(null);
  const setPhoto = (el: ViewInstance | null) => {
    photo.current = el;
    photoRef?.(el);
  };
  const more = () => showActionSheet(choices);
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
      />
      {/* Lifted, a song or photos show on their own; a note keeps its words, which are all it has. */}
      {lifted && post.kind !== "note" ? null : (
        <PostCaption
          text={textOf(post)}
          time={lifted ? undefined : timeOf(post.createdAt)}
          muted={post.kind === "note"}
          onMore={moreOnSong ? undefined : more}
        />
      )}
    </>
  );
  return (
    <>
      {/* Hidden while it's lifted, so only the copy above the blur shows. */}
      <Pressable
        ref={ref}
        onPress={onPress ? () => onPress(photo.current) : undefined}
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
