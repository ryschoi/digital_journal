import { ActivityIndicator, Text as RNText, View } from 'react-native';

import { useTheme } from '@/theme/useTheme';

/**
 * After the last post shown, while older ones are still being read (on opening, after the newest are shown): so the end
 * of what's there doesn't look like the end of the journal.
 */
export function LoadingMore() {
  const { colors, space, type } = useTheme();
  return (
    <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: space[2], paddingVertical: space[6] }}>
      <ActivityIndicator size="small" color={colors.onBoardMuted} />
      <RNText style={[type.widgetCaption, { color: colors.onBoardMuted }]}>Loading older posts</RNText>
    </View>
  );
}
