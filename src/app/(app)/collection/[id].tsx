import * as Haptics from "expo-haptics";
import { router, useIsFocused, useLocalSearchParams } from "expo-router";
import { useMemo, useRef, useState } from "react";
import {
  ActionSheetIOS,
  Alert,
  type GestureResponderEvent,
  Platform,
  Text as RNText,
  View,
} from "react-native";

import { BoardHeader, useHeaderHeight } from "@/components/BoardHeader";
import { PostMap } from "@/components/calendar/PhotoMap";
import { postsIn } from "@/components/collections/CollectionCover";
import { CollectionInfo } from "@/components/collections/CollectionInfo";
import {
  LinerNotes,
  type Detent,
  type LinerNotesHandle,
} from "@/components/collections/LinerNotes";
import { PostPicker } from "@/components/collections/PostPicker";
import { CircleButton } from "@/components/feed/CircleButton";
import { Icon } from "@/components/feed/Icon";
import { deleteCollection, setInCollection } from "@/posts/posts";
import { forgetCollection, useJournal } from "@/posts/usePosts";
import { useTheme } from "@/theme/useTheme";

/** How long after leaving a deleted collection's screen it's deleted: about as long as going back takes. */
const DELETE_AFTER_MS = 400;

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
 * A collection, the whole screen: its photos gathered in a round cluster on a map like the Photos page's, newest in the middle,
 * and its songs and notes in liner notes pulled up over the bottom of it, under a header with its name and a back arrow. Hold a
 * post to take it out of the collection; + chooses posts to add, from all of them.
 */
export default function CollectionScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const { colors, type } = useTheme();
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
  // How it opens: on the photos, with the liner notes down, if there are any photos. Without, the liner notes are what there
  // is to see: halfway up for mostly songs (or as many songs as notes), all the way up for mostly notes.
  const openingDetent = useMemo<Detent>(() => {
    if (hasPhotos) return "closed";
    const songs = shown.filter((p) => p.kind === "song").length;
    const notes = shown.filter((p) => p.kind === "note" && p.text.trim()).length;
    if (songs === 0 && notes === 0) return "closed";
    return notes > songs ? "full" : "half";
  }, [hasPhotos, shown]);

  const onHold = (postId: string) => {
    void Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium);
    askToRemove(() => void setInCollection(id, postId, false));
  };

  return (
    <View style={{ flex: 1, backgroundColor: colors.board }}>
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
        {loading ? null : (
          <PostMap
            posts={shown}
            scrollBar={false}
            round
            // It runs on under the floating header, but drags as if it started below it, so the top photos can be reached.
            topInset={hasPhotos ? headerHeight : 0}
            onHold={onHold}
            // An empty collection is just empty board.
            empty={collection ? "" : "This collection was deleted."}
          />
        )}
      </View>

      <LinerNotes
        // Put on screen afresh once the posts have loaded, so it starts where `initial` says for them. After that it stays
        // where it's left, whatever's added or taken out.
        key={loading ? "loading" : "loaded"}
        initial={openingDetent}
        ref={liner}
        posts={loading ? [] : shown}
        onHold={(postId) =>
          askToRemove(() => void setInCollection(id, postId, false))
        }
        visible={focused && !picking && away === null}
        onDismiss={gone}
      />

      <View
        pointerEvents="box-none"
        style={{ position: "absolute", left: 0, right: 0, top: 0 }}
      >
        <BoardHeader
          floating
          right={
            collection ? (
              <CircleButton
                systemImage="plus"
                materialIcon="add"
                label="Add posts"
                onPress={() => setAway("pick")}
              />
            ) : undefined
          }
          left={
            <CircleButton
              systemImage="chevron.left"
              materialIcon="arrow_back"
              label="Back"
              onPress={() => setAway("back")}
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
