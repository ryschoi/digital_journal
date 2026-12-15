import type { AndroidSymbol, SFSymbol } from 'expo-symbols';
import { ActionSheetIOS, Alert, Platform } from 'react-native';

/** One row in a post's menu: Edit, Delete. */
export type PostAction = { label: string; systemImage: SFSymbol; materialIcon: AndroidSymbol; destructive?: boolean; onPress: () => void };

/** What a post's menu offers: its rows. */
export type PostChoices = { actions: PostAction[] };

/** A post's choices as a sheet, from its ⋮ button. */
export function showActionSheet({ actions }: PostChoices) {
  const rows = actions;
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
