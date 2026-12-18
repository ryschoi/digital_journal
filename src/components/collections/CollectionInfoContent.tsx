import { useState } from "react";
import {
  Pressable,
  StyleSheet,
  Text as RNText,
  TextInput,
  View,
  type TextStyle,
} from "react-native";

import { renameCollection } from "@/posts/posts";
import type { Collection, Post } from "@/posts/types";
import { PRESSED_OPACITY, TEXT_HIT_SLOP } from '@/theme/controls';
import { useTheme } from "@/theme/useTheme";

import { Icon } from "../feed/Icon";
import { CollectionCover, coverChoices } from "./CollectionCover";
import { confirmDeleteCollection } from "./CollectionGrid";
import { CoverPicker } from "./CoverPicker";

/** How wide the popover is. */
export const INFO_WIDTH = 300;
/** The cover, beside the name. */
const COVER = 64;
const COVER_RADIUS = 10;
/** The pencil's circle, and how far in from the cover's bottom-right corner it sits. */
const PENCIL_CIRCLE = 22;
const PENCIL_IN = 4;
const FIELD_RADIUS = 8;

const noOutline: TextStyle = { outlineWidth: 0 };

const plural = (n: number, one: string) => `${n} ${one}${n === 1 ? "" : "s"}`;

/** How many photos (each one, not each post of them), songs and notes are in `posts`. */
export function countsIn(posts: Post[]) {
  let photos = 0;
  let songs = 0;
  let notes = 0;
  for (const p of posts) {
    if (p.kind === "photo") {
      photos += p.photos.length;
      if (p.song) songs += 1;
    } else if (p.kind === "song") songs += 1;
    else {
      if (p.song) songs += 1;
      if (p.text.trim()) notes += 1;
    }
  }
  return { photos, songs, notes };
}

/**
 * What's in a collection's popover, in a row: its cover, with a white pencil in its corner (tap it for a sheet of its pictures to
 * choose another from); and its name, to change, with how many photos, songs and notes are in it just under. Below,
 * Delete Collection, which asks first, then hands the deleting to `onDelete` (so the screen can get out of the way first).
 * `posts` are its posts, newest first.
 */
export function CollectionInfoContent({
  collection,
  posts,
  onDelete,
}: {
  collection: Collection;
  posts: Post[];
  onDelete: () => void;
}) {
  const { colors, space, type } = useTheme();
  const [name, setName] = useState(collection.name);
  const [choosing, setChoosing] = useState(false);
  const counts = countsIn(posts);
  const canChoose = coverChoices(posts).length > 0;

  // Saved when it's done being typed (return, or the popover closing); an empty name goes back to what it was.
  const save = () => {
    const trimmed = name.trim();
    if (!trimmed) return setName(collection.name);
    if (trimmed !== collection.name)
      void renameCollection(collection.id, trimmed);
  };

  const remove = () =>
    confirmDeleteCollection(collection.name, onDelete);

  return (
    <View style={{ width: INFO_WIDTH }}>
      <View
        style={{
          padding: space[4],
          flexDirection: "row",
          alignItems: "center",
          gap: space[4],
        }}
      >
        <Pressable
          onPress={() => setChoosing(true)}
          disabled={!canChoose}
          accessibilityRole="button"
          accessibilityLabel="Change cover"
          hitSlop={TEXT_HIT_SLOP}
          style={({ pressed }) => ({ opacity: pressed ? PRESSED_OPACITY : 1 })}
        >
          <CollectionCover
            posts={posts}
            size={COVER}
            radius={COVER_RADIUS}
            cover={collection.cover}
          />
          {canChoose ? (
            // Inside the cover's corner: white, on a dark see-through circle so it shows on light pictures too.
            <View
              pointerEvents="none"
              style={{
                position: "absolute",
                right: PENCIL_IN,
                bottom: PENCIL_IN,
                width: PENCIL_CIRCLE,
                height: PENCIL_CIRCLE,
                borderRadius: PENCIL_CIRCLE / 2,
                alignItems: "center",
                justifyContent: "center",
                backgroundColor: colors.boardScrim,
              }}
            >
              <Icon
                ios="pencil"
                material="edit"
                size={11}
                weight="bold"
                color={colors.onBoard}
              />
            </View>
          ) : null}
        </Pressable>

        {/* The name, and just under it, what's in the collection. */}
        <View style={{ flex: 1, gap: space[2] }}>
          <TextInput
            value={name}
            onChangeText={setName}
            onEndEditing={save}
            onSubmitEditing={save}
            maxLength={60}
            returnKeyType="done"
            placeholder="Name"
            placeholderTextColor={colors.onBoardMuted}
            accessibilityLabel="Collection name"
            style={[
              type.sheetBody,
              {
                color: colors.onBoard,
                paddingHorizontal: space[3],
                paddingVertical: space[2],
                borderRadius: FIELD_RADIUS,
                backgroundColor: colors.widgetFill,
              },
              noOutline,
            ]}
          />
          <RNText
            numberOfLines={1}
            style={[
              type.widgetText,
              { color: colors.onBoardMuted, paddingLeft: 4 },
            ]}
          >
            {[
              plural(counts.photos, "photo"),
              plural(counts.songs, "song"),
              plural(counts.notes, "note"),
            ].join(", ")}
          </RNText>
        </View>

        <CoverPicker
          collection={collection}
          posts={posts}
          visible={choosing}
          onClose={() => setChoosing(false)}
        />
      </View>

      <View
        style={{
          height: StyleSheet.hairlineWidth,
          backgroundColor: colors.coverOutline,
        }}
      />
      <Pressable
        onPress={remove}
        accessibilityRole="button"
        accessibilityHint="Its posts stay in your journal."
        style={({ pressed }) => ({
          flexDirection: "row",
          alignItems: "center",
          justifyContent: "space-between",
          paddingHorizontal: space[5],
          paddingVertical: space[3],
          backgroundColor: pressed ? colors.widgetFill : "transparent",
        })}
      >
        <RNText style={[type.sheetBody, { color: colors.onBoardDanger }]}>
          Delete Collection
        </RNText>
        <Icon
          ios="trash"
          material="delete"
          size={type.sheetBody.fontSize}
          color={colors.onBoardDanger}
        />
      </Pressable>
    </View>
  );
}
