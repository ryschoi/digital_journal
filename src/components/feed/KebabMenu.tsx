import { MoreButton } from './PostView';
import { showActionSheet, type PostAction } from './postActions';

export type KebabMenuProps = { actions: PostAction[]; accessibilityLabel: string };

/** A ⋮ that opens its choices. Here (Android, web) as a sheet; on iOS as the system's pull-down menu (see KebabMenu.ios.tsx). */
export function KebabMenu({ actions, accessibilityLabel }: KebabMenuProps) {
  return <MoreButton accessibilityLabel={accessibilityLabel} onPress={() => showActionSheet({ actions })} />;
}
