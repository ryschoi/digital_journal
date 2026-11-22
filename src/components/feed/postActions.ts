import type { AndroidSymbol, SFSymbol } from 'expo-symbols';
import { ActionSheetIOS, Alert, Platform } from 'react-native';

import type { SongSize } from '@/posts/types';

import { SIZES } from './coverSizes';

/** One row in a post's menu: Edit, Delete. */
export type PostAction = { label: string; systemImage: SFSymbol; materialIcon: AndroidSymbol; destructive?: boolean; onPress: () => void };

/** What a post's menu offers: a song's cover size (shown as a pair of choices on top), then its rows. */
export type PostChoices = {
  cover?: { size: SongSize; onChange: (size: SongSize) => void };
  actions: PostAction[];
};

/** A post's choices as a sheet, from its ⋮ button. The cover size becomes a "Switch to…" row. */
export function showActionSheet({ cover, actions }: PostChoices) {
  const other = cover ? SIZES.find((s) => s.size !== cover.size)! : null;
  const rows = [
    ...(cover && other ? [{ label: `Switch to ${other.label.toLowerCase()}`, onPress: () => cover.onChange(other.size) }] : []),
    ...actions,
  ];
  if (Platform.OS === 'ios') {
    const cancel = rows.length;
    ActionSheetIOS.showActionSheetWithOptions(
      {
        options: [...rows.map((a) => a.label), 'Cancel'],
        // Every destructive row in red, not just the first.
        destructiveButtonIndex: rows.flatMap((a, i) => ('destructive' in a && a.destructive ? [i] : [])),
        cancelButtonIndex: cancel,
      },
      (i) => rows[i]?.onPress(),
    );
    return;
  }
  Alert.alert('Post', undefined, [
    ...rows.map((a) => ({ text: a.label, style: 'destructive' in a && a.destructive ? ('destructive' as const) : undefined, onPress: a.onPress })),
    { text: 'Cancel', style: 'cancel' as const },
  ]);
}
