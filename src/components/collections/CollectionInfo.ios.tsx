import { Group, Host, Popover, Rectangle, RNHostView } from '@expo/ui/swift-ui';
import { foregroundStyle, preferredColorScheme } from '@expo/ui/swift-ui/modifiers';
import { StyleSheet, View } from 'react-native';

import type { CollectionInfoProps } from './CollectionInfo';
import { CollectionInfoContent } from './CollectionInfoContent';

/**
 * The system popover (see CollectionInfo.tsx for what's in it), pointing up at `children`, the collection's name in the
 * header. Tapping the name is left to the header; this only shows the popover from under it.
 */
export function CollectionInfo({ collection, posts, open, onClose, onDelete, children }: CollectionInfoProps) {
  return (
    // Can shrink, so a long name inside it is cut off rather than pushing past its room.
    <View style={{ flexShrink: 1 }}>
      {children}
      {collection ? (
        // Behind the name, the same size: what the popover points at. It takes no touches, so the name's tap still works.
        <Host pointerEvents="none" style={StyleSheet.absoluteFill}>
          <Popover
            isPresented={open}
            onIsPresentedChange={(p) => {
              if (!p) onClose();
            }}
            attachmentAnchor="bottom"
            arrowEdge="top"
          >
            <Popover.Trigger>
              <Rectangle modifiers={[foregroundStyle('clear')]} />
            </Popover.Trigger>
            <Popover.Content>
              {/* The board's always dark, and so is what's written in here. */}
              <Group modifiers={[preferredColorScheme('dark')]}>
                <RNHostView matchContents>
                  <CollectionInfoContent collection={collection} posts={posts} onDelete={onDelete} />
                </RNHostView>
              </Group>
            </Popover.Content>
          </Popover>
        </Host>
      ) : null}
    </View>
  );
}
