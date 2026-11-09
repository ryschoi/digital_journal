import type { ReactNode } from 'react';
import { Modal, Pressable, StyleSheet, View } from 'react-native';

import { RADIUS, useHeaderHeight } from '@/components/BoardHeader';
import type { Collection, Post } from '@/posts/types';
import { useTheme } from '@/theme/useTheme';

import { CollectionInfoContent } from './CollectionInfoContent';

export type CollectionInfoProps = {
  /** Missing once it's been deleted: then there's nothing to show. */
  collection: Collection | undefined;
  /** Its posts, newest first. */
  posts: Post[];
  open: boolean;
  onClose: () => void;
  /** Delete was confirmed in here: the screen should go, and delete it once it's gone. */
  onDelete: () => void;
  /** What it points at: the collection's name, in the header. */
  children: ReactNode;
};

/**
 * A collection's popover, from its name in the header: change its name, see how many photos, songs and notes are in it,
 * choose its cover, or delete it. On web and Android, a box just under the header (iOS has the system popover, in
 * CollectionInfo.ios.tsx); tap outside it to close it.
 */
export function CollectionInfo({ collection, posts, open, onClose, onDelete, children }: CollectionInfoProps) {
  const { colors, space, shadow } = useTheme();
  const headerHeight = useHeaderHeight();
  return (
    <>
      {children}
      {collection ? (
        <Modal transparent visible={open} animationType="fade" onRequestClose={onClose}>
          <Pressable style={StyleSheet.absoluteFill} onPress={onClose} accessibilityLabel="Close" />
          <View
            style={{
              position: 'absolute',
              top: headerHeight + space[2],
              alignSelf: 'center',
              borderRadius: RADIUS,
              borderCurve: 'continuous',
              backgroundColor: colors.board,
              borderWidth: StyleSheet.hairlineWidth,
              borderColor: colors.coverOutline,
              boxShadow: shadow.high,
              overflow: 'hidden',
            }}
          >
            <CollectionInfoContent collection={collection} posts={posts} onDelete={onDelete} />
          </View>
        </Modal>
      ) : null}
    </>
  );
}
