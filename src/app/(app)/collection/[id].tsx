import * as Haptics from "expo-haptics";
import Animated, { FadeIn, FadeOut } from "react-native-reanimated";
import { router, useIsFocused, useLocalSearchParams } from "expo-router";
import { useMemo, useRef, useState } from "react";
import {
  ActionSheetIOS,
  Alert,
  type GestureResponderEvent,
  Platform,
  ScrollView,
  Text as RNText,
  useWindowDimensions,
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
import {
  FullPost,
  type ScreenRect,
} from "@/components/collections/FullPost";
import { PostPicker } from "@/components/collections/PostPicker";
import { CircleButton } from "@/components/feed/CircleButton";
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
 * faded around it, or off them, to go on to others, and tap the one zoomed in on to see its post in full (`opened`). The play
 * button, bottom right, tours the photos oldest to newest from there, and nothing zooms back out by itself. Without any photos
 * there's no map, so its songs and notes are the screen itself, not a sheet; the sheet comes once a photo's added. Hold a
 * post on the map to take it out of the collection; + chooses posts to add, from all of them.
 */
export default function CollectionScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const { colors, space, type } = useTheme();
  const insets = useSafeAreaInsets();
  const headerHeight = useHeaderHeight();
  const { posts, collections, loading } = useJournal();
  const collection = collections.find((c) => c.id === id);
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

  // The map's tour and zoom (see PostMapHandle): whether it's touring, and whether a photo's zoomed in on.
  const map = useRef<PostMapHandle>(null);
  const [touring, setTouring] = useState(false);
  const [zoomed, setZoomed] = useState(false);
  // A photo's post shown in full, over everything, and which of its photos.
  const [opened, setOpened] = useState<{
    postId: string;
    photo: number;
    from: ScreenRect;
  } | null>(null);
  const openedPost = opened ? byId.get(opened.postId) : undefined;
  const { choicesFor, sheets } = usePostActions({ posts, collections });
  const { width } = useWindowDimensions();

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
        {
          label: "Remove from Collection",
          systemImage: "rectangle.stack.badge.minus",
          materialIcon: "remove_circle_outline",
          destructive: true,
          onPress: () => void setInCollection(id, postId, false),
        },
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
              onView={setView}
              // Posts are added from the header's +, from all of them.
              newPost={false}
              map={(wiring) => (
                <PostMap
                  posts={shown}
                  scrollBar={false}
                  round
                  // It runs on under the floating header, but drags as if it started below it, so the top photos can be reached.
                  topInset={headerHeight}
                  onHold={onHold}
                  {...wiring}
                  // A tap zooms in on that photo, and another opens it in full (the header switches to the feed).
                  onOpenPost={undefined}
                  ref={map}
                  onTouring={setTouring}
                  onFocus={setZoomed}
                  onOpenFull={(postId, photo, from) =>
                    setOpened({ postId, photo, from })
                  }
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
                onHold={(postId) =>
                  askToRemove(() => void setInCollection(id, postId, false))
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

        {/* Bottom right, above the liner notes' handle (or, with no songs or notes, down where it would be): play the tour from
            the photo zoomed in on (or the first), or stop it; and, zoomed in on one, back out to all of them. */}
        {!loading && hasPhotos && view === "map" && !opened ? (
          <Animated.View
            entering={FadeIn.duration(200)}
            exiting={FadeOut.duration(200)}
            pointerEvents="box-none"
            style={{
              position: "absolute",
              right: space[4],
              bottom:
                insets.bottom +
                (songs.length > 0 || notes.length > 0 ? LINER_PEEK : 0) +
                space[3],
              gap: space[3],
              alignItems: "center",
            }}
          >
            {/* One at a time: zoomed in on a photo, the way back out; otherwise play (or, touring, pause). */}
            {zoomed && !touring ? (
              <CircleButton
                systemImage="arrow.down.right.and.arrow.up.left"
                materialIcon="zoom_out_map"
                label="Zoom out"
                onPress={() => map.current?.zoomOut()}
              />
            ) : (
              <CircleButton
                systemImage={touring ? "pause.fill" : "play.fill"}
                materialIcon={touring ? "pause" : "play_arrow"}
                label={touring ? "Pause" : "Play"}
                onPress={() =>
                  touring ? map.current?.pause() : map.current?.play()
                }
              />
            )}
          </Animated.View>
        ) : null}

        {/* Only over the photos: it starts down, on them, and stays where it's left, whatever's added or taken out. */}
        {!loading && hasPhotos ? (
          <LinerNotes
            ref={liner}
            posts={shown}
            onHold={(postId) =>
              askToRemove(() => void setInCollection(id, postId, false))
            }
            visible={
              linerShown && focused && !picking && !opened && away === null
            }
            onDismiss={gone}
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
                    gap: space[4],
                  }}
                >
                  {/* As on the Posts page: the map, or a feed of everything in it. Only with photos to put on the map. */}
                  {hasPhotos ? (
                    <ViewToggle
                      view={view}
                      onView={(to) => mapFeed.current?.show(to)}
                    />
                  ) : null}
                  <CircleButton
                    systemImage="plus"
                    materialIcon="add"
                    label="Add posts"
                    onPress={() => go("pick")}
                  />
                </View>
              ) : undefined
            }
            left={
              <CircleButton
                systemImage="chevron.left"
                materialIcon="arrow_back"
                label="Back"
                onPress={() => go("back")}
              />
            }
            // Tap the name for its popover: rename it, see what's in it, choose its cover.
            onTitlePress={collection ? () => setInfo(true) : undefined}
            title={
              <CollectionInfo
                collection={collection}
                posts={shown}
                open={info}
                onClose={() => setInfo(false)}
                onDelete={leaveAndDelete}
              >
                <View
                  style={{ flexDirection: "row", alignItems: "center", gap: 4 }}
                >
                  <RNText
                    numberOfLines={1}
                    style={[
                      type.boardDateStrong,
                      { color: colors.onBoard, maxWidth: 200 },
                    ]}
                  >
                    {collection?.name ?? ""}
                  </RNText>
                  {collection ? (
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

        {/* A photo's post in full, as it is in the feed (its song, details and caption; photos pinch to zoom), over all of it, the
            header too, with its own way out. Its photo glides there from the map, and back (see FullPost). */}
        {opened && openedPost ? (
          <FullPost
            post={openedPost}
            photo={opened.photo}
            from={opened.from}
            width={width}
            choices={choicesFor(openedPost)}
            onClosed={() => setOpened(null)}
          />
        ) : null}
      </PhotoZoomProvider>
      {sheets}

      {collection ? (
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
