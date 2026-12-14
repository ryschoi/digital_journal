import * as Haptics from "expo-haptics";
import { router, useIsFocused, useLocalSearchParams } from "expo-router";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  AccessibilityInfo,
  ActionSheetIOS,
  Alert,
  type GestureResponderEvent,
  Platform,
  ScrollView,
  Text as RNText,
  View,
} from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { BoardHeader, useHeaderHeight } from "@/components/BoardHeader";
import { ViewToggle } from "@/components/calendar/CalendarHeader";
import { PostMap, type PostMapHandle } from "@/components/calendar/PhotoMap";
import { postsIn } from "@/components/collections/CollectionCover";
import { CollectionInfo } from "@/components/collections/CollectionInfo";
import {
  LinerNotes,
  type LinerNotesHandle,
} from "@/components/collections/LinerNotes";
import { PostPicker } from "@/components/collections/PostPicker";
import { GlassButton } from "@/components/feed/Glass";
import { Icon } from "@/components/feed/Icon";
import {
  MapFeed,
  type MapFeedHandle,
  type PhotosView,
} from "@/components/feed/MapFeed";
import { PhotoZoomProvider } from "@/components/feed/PhotoZoom";
import { showActionSheet } from "@/components/feed/postActions";
import { usePostActions } from "@/components/feed/usePostActions";
import { deleteCollection, setInCollection } from "@/posts/posts";
import { forgetCollection, useJournal } from "@/posts/usePosts";
import {
  hasLinerNotes,
  linerPosts,
  Tracklist,
} from "@/components/collections/LinerNotesContent";
import { PlaybackButtons } from "@/components/collections/PlaybackButtons";
import type { SongInfo } from "@/posts/song";
import { usePreview } from "@/posts/usePreview";
import { useTheme } from "@/theme/useTheme";

/** How long after leaving a deleted collection's screen it's deleted: about as long as going back takes. */
const DELETE_AFTER_MS = 400;
/** How tall the liner notes' handle is above the bottom of the screen, which the map's buttons sit above (see LinerNotes). */
const LINER_PEEK = 72;

/** Takes a post out of a collection, once asked: holding it on the map. */
function askToRemove(onRemove: () => void) {
  if (Platform.OS === "ios") {
    ActionSheetIOS.showActionSheetWithOptions(
      {
        options: ["Remove from Collection", "Cancel"],
        destructiveButtonIndex: 0,
        cancelButtonIndex: 1,
      },
      (i) => {
        if (i === 0) onRemove();
      },
    );
    return;
  }
  Alert.alert("Remove from Collection?", "The post stays in your journal.", [
    { text: "Cancel", style: "cancel" },
    { text: "Remove", style: "destructive", onPress: onRemove },
  ]);
}

/**
 * A collection, the whole screen: its photos gathered in a round cluster on a map like the Posts page's, newest in the middle,
 * and its songs and notes in liner notes pulled up over the bottom of it, under a header with its name and a back arrow. As on
 * the Posts page (see MapFeed), the header's button switches the map to a feed of everything in it; tapping a post in the
 * feed goes back to it on the map. Tapping a photo on the map zooms in on it, the rest fading back around it; tap the ones
 * faded around it, or off them, to go on to others, and tap the one zoomed in on to open it in the feed, its post in the
 * middle (pinch in on it there to come back). The play
 * button, bottom right, tours the photos oldest to newest from there, and nothing zooms back out by itself. Without any photos
 * there's no map, so its songs and notes are the screen itself, not a sheet; the sheet comes once a photo's added. Hold a
 * post on the map to take it out of the collection; + chooses posts to add, from all of them.
 */
export default function CollectionScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const { colors, space, type } = useTheme();
  const insets = useSafeAreaInsets();
  const headerHeight = useHeaderHeight();
  const { posts, collections, smartCollections, loading } = useJournal();
  const collection = collections.find((c) => c.id === id) ?? smartCollections.find((c) => c.id === id);
  // A premade collection ("This past week") picks its own posts: nothing's added, removed, renamed or deleted by hand.
  const editable = collection !== undefined && !collection.smart;
  // Choosing posts to add, from all of them.
  const [picking, setPicking] = useState(false);
  // Its popover, from its name.
  const [info, setInfo] = useState(false);
  // On the way somewhere: back, or to choose posts. On iOS the liner notes are a sheet of their own, which has to be put away
  // first, so the going waits for it to be gone.
  const [away, setAway] = useState<"back" | "pick" | null>(null);
  const focused = useIsFocused();
  // The map or the feed of its posts (see MapFeed).
  const [view, setView] = useState<PhotosView>("map");
  const mapFeed = useRef<MapFeedHandle>(null);
  // A tap on the map (not a drag or pinch, which still move it) puts the liner notes down if they're up.
  const liner = useRef<LinerNotesHandle>(null);
  const touch = useRef<{ x: number; y: number; at: number } | null>(null);
  const tapEnded = (e: GestureResponderEvent) => {
    const start = touch.current;
    touch.current = null;
    const t = e.nativeEvent;
    if (
      start &&
      Date.now() - start.at < 300 &&
      Math.hypot(t.pageX - start.x, t.pageY - start.y) < 10
    )
      liner.current?.close();
  };
  const gone = () => {
    if (away === "back") {
      if (router.canGoBack()) router.back();
      else router.replace("/");
      return;
    }
    if (away === "pick") setPicking(true);
    setAway(null);
  };
  // Deleting it: the popover closes and the screen goes back straight away, and the collection's deleted once the screen's
  // gone. Deleted any sooner, the screen and the popover would be pulled out from under themselves on the way out, which
  // holds the going back up.
  const leaveAndDelete = () => {
    setInfo(false);
    requestAnimationFrame(() => {
      if (router.canGoBack()) router.back();
      else router.replace("/");
    });
    setTimeout(
      () => void deleteCollection(id).then(() => forgetCollection(id)),
      DELETE_AFTER_MS,
    );
  };
  const byId = useMemo(() => new Map(posts.map((p) => [p.id, p])), [posts]);
  const shown = useMemo(
    () => (collection ? postsIn(collection, byId) : []),
    [collection, byId],
  );

  const hasPhotos = shown.some((p) => p.kind === "photo");
  // Without photos, the songs and notes are listed on the screen itself.
  const listed = !hasPhotos && hasLinerNotes(shown);
  const { songs, notes } = useMemo(() => linerPosts(shown), [shown]);
  // The soundtrack in order, oldest first: what a preview that ends goes on to (see usePreview).
  const soundtrack = useMemo(() => songs.map((s) => s.song), [songs]);
  // What plays on between photos with songs, on the map: only songs no photo there plays itself, so a photo's song never
  // starts before that photo's in focus (and then flips to another and back as the map goes on to it).
  const between = useMemo(() => {
    const photos = new Set(shown.flatMap((p) => (p.kind === "photo" && p.song ? [p.song.url] : [])));
    return soundtrack.filter((s) => !photos.has(s.url));
  }, [shown, soundtrack]);
  // Without photos there's no map or feed, and with one added again it starts on the map.
  if (!hasPhotos && view !== "map") setView("map");
  // The liner notes are only over the map; the feed has the songs and notes in it.
  const linerShown = hasPhotos && view === "map";
  // Going somewhere waits for the liner notes to be put away; without them (no photos, or on the feed) there's nothing to
  // wait for.
  const go = (where: "back" | "pick") => {
    if (linerShown && focused && !picking) return setAway(where);
    if (where === "pick") return setPicking(true);
    if (router.canGoBack()) router.back();
    else router.replace("/");
  };

  // The map's tour (see PostMapHandle): whether it's touring.
  const map = useRef<PostMapHandle>(null);
  const [touring, setTouring] = useState(false);
  const touringRef = useRef(false);
  const onTouring = useCallback((on: boolean) => {
    touringRef.current = on;
    setTouring(on);
  }, []);
  const togglePlay = useCallback(() => (touringRef.current ? map.current?.pause() : map.current?.play()), []);
  // The photo in focus on the map, or the post the feed rests on, plays its song's preview, if it has one (see usePreview).
  const [focusedPost, setFocusedPost] = useState<string | null>(null);
  // Which photo of it, so another photo of the same post is a new focus (its song checked again) too.
  const [focusedKey, setFocusedKey] = useState<string | null>(null);
  const [feedPost, setFeedPost] = useState<string | null>(null);
  const inFeed = view === "feed";
  // Mutes the previews (they carry on silently, so unmuting picks up where they've got to).
  const [muted, setMuted] = useState(false);
  // How fast the tour goes, and whether it reduces movement (starting from the device's own setting, see below), and whether
  // their card is showing. Whether the liner notes are up, which the buttons make way for.
  const [tourSpeed, setTourSpeed] = useState(1);
  const [reduceMovement, setReduceMovement] = useState(false);
  const [linerUp, setLinerUp] = useState(false);
  const toggleMute = useCallback(() => setMuted((m) => !m), []);
  useEffect(() => {
    void AccessibilityInfo.isReduceMotionEnabled().then((on) => on && setReduceMovement(true));
  }, []);
  // A song tapped in the liner notes (or the list without photos): it plays as if its photo were in focus, until the map
  // moves on to another photo, or it's left for the feed.
  const [chosen, setChosen] = useState<SongInfo | null>(null);
  if (inFeed && chosen) setChosen(null);
  const watched = inFeed ? feedPost : focusedPost;
  const watchedPost = byId.get(watched ?? "");
  // On the map only photos have songs in focus; in the feed, any post with one (a song post, or a note or photos with a song).
  const watchedSong =
    (!inFeed && chosen) ||
    (watchedPost?.kind === "photo" || (inFeed && watchedPost)
      ? watchedPost.song
      : undefined);
  // A photo or post with no song leaves the music going; it fades out when nothing's in focus any more (or the page is left).
  const { state: preview, playing } = usePreview(
    watchedSong,
    focused && !picking && (view === "map" || inFeed) && (watched !== null || (!inFeed && !!chosen)),
    between,
    touring && !inFeed,
    inFeed ? feedPost : chosen ? `chosen:${chosen.url}` : focusedKey,
    // In the feed it's the post's own song, over and over.
    inFeed,
    muted,
    // A song tapped in the liner notes cuts straight in, rather than crossfading.
    !inFeed && !!chosen,
  );
  const { choicesFor, sheets } = usePostActions({ posts, collections });

  // Holding a photo on the map: its menu, as its ⋮ has it (Edit, Delete), and taking it out of the collection, in between.
  const onHold = (postId: string) => {
    const post = byId.get(postId);
    if (!post) return;
    void Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium);
    const { actions } = choicesFor(post);
    const edit = actions.filter((a) => a.label === "Edit");
    const del = actions.filter((a) => a.label === "Delete");
    showActionSheet({
      actions: [
        ...edit,
        ...(editable
          ? [
              {
                label: "Remove from Collection",
                systemImage: "rectangle.stack.badge.minus" as const,
                materialIcon: "remove_circle_outline" as const,
                destructive: true,
                onPress: () => void setInCollection(id, postId, false),
              },
            ]
          : []),
        ...del,
      ],
    });
  };

  return (
    <View style={{ flex: 1, backgroundColor: colors.board }}>
      {/* A photo in the feed pinched to zoom grows over all of it, the header too. */}
      <PhotoZoomProvider>
        {/* Runs up under the header, so photos dragged up blur behind it (as the feed does under its dates). With no photos,
          what it says instead starts below the header. */}
        <View
          onTouchStart={(e) => {
            const t = e.nativeEvent;
            touch.current =
              t.touches.length > 1
                ? null
                : { x: t.pageX, y: t.pageY, at: Date.now() };
          }}
          // The map's own tap (zooming to a photo) can take the touch over, which ends it as cancelled; that's still a tap.
          onTouchEnd={tapEnded}
          onTouchCancel={tapEnded}
          style={{
            flex: 1,
            paddingTop: hasPhotos ? 0 : headerHeight,
          }}
        >
          {loading ? null : hasPhotos ? (
            <MapFeed
              ref={mapFeed}
              posts={shown}
              collections={collections}
              topInset={headerHeight}
              onView={(to) => {
                setView(to);
                // The post it rested on is stale once it's left.
                if (to !== "feed") setFeedPost(null);
              }}
              onCentred={setFeedPost}
              // Posts are added from the header's +, from all of them.
              newPost={false}
              // Its feed goes one post at a time, the one in the middle lit up.
              paged
              map={(wiring) => (
                <PostMap
                  posts={shown}
                  scrollBar={false}
                  // A round cluster, with the notes' words among the photos.
                  round
                  notes
                  // It runs on under the floating header, but drags as if it started below it, so the top photos can be reached.
                  topInset={headerHeight}
                  onHold={onHold}
                  {...wiring}
                  // A tap zooms in on that photo, and another opens it in the feed, its post in the middle; pinching in on it
                  // there comes back.
                  stepThrough
                  ref={map}
                  onTouring={onTouring}
                  tourSpeed={tourSpeed}
                  reduceMovement={reduceMovement}
                  onFocusPost={(postId, key) => {
                    setChosen(null);
                    setFocusedPost(postId);
                    setFocusedKey(key);
                  }}
                  preview={preview}
                  // An empty collection is just empty board.
                  empty={collection ? "" : "This collection was deleted."}
                />
              )}
            />
          ) : listed ? (
            <ScrollView
              contentContainerStyle={{
                paddingTop: space[5],
                paddingBottom: insets.bottom + space[6],
              }}
              showsVerticalScrollIndicator={false}
            >
              <Tracklist
                songs={songs}
                notes={notes}
                playing={playing}
                onPlay={setChosen}
                onHold={(postId) =>
                  editable && askToRemove(() => void setInCollection(id, postId, false))
                }
              />
            </ScrollView>
          ) : (
            // An empty or deleted collection: just the map's empty board.
            <PostMap
              posts={shown}
              scrollBar={false}
              round
              empty={collection ? "" : "This collection was deleted."}
            />
          )}
        </View>

        {/* Only over the photos: it starts down, on them, and stays where it's left, whatever's added or taken out. */}
        {!loading && hasPhotos ? (
          <LinerNotes
            ref={liner}
            posts={shown}
            playing={playing}
            onPlay={setChosen}
            onHold={(postId) =>
              editable && askToRemove(() => void setInCollection(id, postId, false))
            }
            visible={
              linerShown && focused && !picking && away === null
            }
            onDismiss={gone}
            onOpen={setLinerUp}
          />
        ) : null}

        {/* Bottom right, above the liner notes' handle (or, with no songs or notes, down where it would be): play the tour from
            the photo zoomed in on (or the first), or stop it; mute; the playback options. Drawn after the liner notes, so their
            fade doesn't cover it, and put away while they're up. */}
        {!loading && hasPhotos && view === "map" && !linerUp ? (
          <PlaybackButtons
            bottom={insets.bottom + (songs.length > 0 ? LINER_PEEK : 0) + space[3]}
            touring={touring}
            showMute={touring || !!playing}
            muted={muted}
            onToggleMute={toggleMute}
            onTogglePlay={togglePlay}
            speed={tourSpeed}
            onSpeed={setTourSpeed}
            reduceMovement={reduceMovement}
            onReduceMovement={setReduceMovement}
          />
        ) : null}

        <View
          pointerEvents="box-none"
          style={{ position: "absolute", left: 0, right: 0, top: 0 }}
        >
          <BoardHeader
            floating
            right={
              collection ? (
                <View
                  style={{
                    flexDirection: "row",
                    alignItems: "center",
                    gap: space[3],
                  }}
                >
                  {/* As on the Posts page: the map, or a feed of everything in it. Only with photos to put on the map. */}
                  {hasPhotos ? (
                    <ViewToggle
                      view={view}
                      onView={(to) => mapFeed.current?.show(to)}
                      bare
                    />
                  ) : null}
                  {editable ? (
                    <GlassButton
                      ios="plus"
                      material="add"
                      accessibilityLabel="Add posts"
                      onPress={() => go("pick")}
                    />
                  ) : null}
                </View>
              ) : undefined
            }
            left={
              <GlassButton
                ios="chevron.left"
                material="arrow_back"
                accessibilityLabel="Back"
                onPress={() => go("back")}
              />
            }
            // Tap the name for its popover: rename it, see what's in it, choose its cover.
            onTitlePress={editable ? () => setInfo(true) : undefined}
            title={
              <CollectionInfo
                collection={collection}
                posts={shown}
                open={info}
                onClose={() => setInfo(false)}
                onDelete={leaveAndDelete}
              >
                <View
                  style={{ flexDirection: "row", alignItems: "center", gap: 4, flexShrink: 1 }}
                >
                  <RNText
                    numberOfLines={1}
                    style={[
                      type.boardDateStrong,
                      {
                        color: colors.onBoard,
                        // A long name takes the room between the buttons (the header works out how much), cut off with …
                        flexShrink: 1,
                      },
                    ]}
                  >
                    {collection?.name ?? ""}
                  </RNText>
                  {editable ? (
                    // As tall as a line of the title, so it sits in the middle of the words rather than of its own box.
                    <View
                      style={{
                        height: type.boardDateStrong.lineHeight,
                        justifyContent: "center",
                      }}
                    >
                      <Icon
                        ios="chevron.down"
                        material="expand_more"
                        size={14}
                        weight="bold"
                        color={colors.onBoardMuted}
                      />
                    </View>
                  ) : null}
                </View>
              </CollectionInfo>
            }
          />
        </View>
      </PhotoZoomProvider>
      {sheets}

      {editable && collection ? (
        <PostPicker
          collection={collection}
          posts={posts}
          visible={picking}
          onClose={() => setPicking(false)}
        />
      ) : null}
    </View>
  );
}
