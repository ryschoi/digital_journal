import * as Haptics from "expo-haptics";
import { router, useLocalSearchParams } from "expo-router";
import { useMemo, useState } from "react";
import {
  ActionSheetIOS,
  Alert,
  Platform,
  Text as RNText,
  View,
} from "react-native";

import { BoardHeader, useHeaderHeight } from "@/components/BoardHeader";
import { PostMap } from "@/components/calendar/PhotoMap";
import { postsIn } from "@/components/collections/CollectionCover";
import { PostPicker } from "@/components/collections/PostPicker";
import { CircleButton } from "@/components/feed/CircleButton";
import { setInCollection } from "@/posts/posts";
import { useJournal } from "@/posts/usePosts";
import { useTheme } from "@/theme/useTheme";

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
 * A collection, the whole screen: its posts gathered in a round cluster on a map like the Photos page's (photos, songs' covers,
 * notes' words), newest in the middle, under a header with its name and a back arrow. Hold a post to take it out of the collection; + chooses posts to add, from all of them.
 */
export default function CollectionScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const { colors, type } = useTheme();
  const headerHeight = useHeaderHeight();
  const { posts, collections, loading } = useJournal();
  const collection = collections.find((c) => c.id === id);
  // Choosing posts to add, from all of them.
  const [picking, setPicking] = useState(false);
  const byId = useMemo(() => new Map(posts.map((p) => [p.id, p])), [posts]);
  const shown = useMemo(
    () => (collection ? postsIn(collection, byId) : []),
    [collection, byId],
  );

  const onHold = (postId: string) => {
    void Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium);
    askToRemove(() => void setInCollection(id, postId, false));
  };

  return (
    <View style={{ flex: 1, backgroundColor: colors.board }}>
      {/* Starts under the header, as the Photos page does. */}
      <View style={{ flex: 1, paddingTop: headerHeight }}>
        {loading ? null : (
          <PostMap
            posts={shown}
            everything
            scrollBar={false}
            round
            onHold={onHold}
            empty={
              collection
                ? "Nothing here yet. Tap + to choose posts to add."
                : "This collection was deleted."
            }
          />
        )}
      </View>

      <View
        pointerEvents="box-none"
        style={{ position: "absolute", left: 0, right: 0, top: 0 }}
      >
        <BoardHeader
          right={
            collection ? (
              <CircleButton
                systemImage="plus"
                materialIcon="add"
                label="Add posts"
                onPress={() => setPicking(true)}
              />
            ) : undefined
          }
          left={
            <CircleButton
              systemImage="chevron.left"
              materialIcon="arrow_back"
              label="Back"
              onPress={() =>
                router.canGoBack() ? router.back() : router.replace("/")
              }
            />
          }
          title={
            <RNText
              numberOfLines={1}
              style={[
                type.boardDateStrong,
                { color: colors.onBoard, maxWidth: 220 },
              ]}
            >
              {collection?.name ?? ""}
            </RNText>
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
