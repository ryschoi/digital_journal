import { router } from 'expo-router';
import type { ReactNode } from 'react';
import { ActivityIndicator, Alert, Platform, PlatformColor, Pressable, ScrollView, Text as RNText, View, type ColorValue } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { useAuth } from '@/auth/AuthProvider';
import { Icon } from '@/components/feed/Icon';
import { LOCAL_ONLY } from '@/lib/localMode';
import { useJournal } from '@/posts/usePosts';
import { syncEngine } from '@/sync/syncEngine';
import { describeSyncStatus, useSyncStatus } from '@/sync/useSyncStatus';
import { useTheme } from '@/theme/useTheme';

function confirm(message: string, onConfirm: () => void) {
  if (Platform.OS === 'web') {
    if (window.confirm(message)) onConfirm();
    return;
  }
  Alert.alert(message, undefined, [
    { text: 'Cancel', style: 'cancel' },
    { text: 'Sign out', style: 'destructive', onPress: onConfirm },
  ]);
}

const plural = (n: number, one: string) => `${n.toLocaleString()} ${one}${n === 1 ? '' : 's'}`;

/** Corners of a group of rows, as in the Photos profile sheet. */
const GROUP_RADIUS = 26;
const ROW_HEIGHT = 52;
const SIDE = 16;

/**
 * The account page, laid out like the profile sheet in Apple's own apps (Photos, say): a big avatar and name, then rounded
 * groups of rows under small grey headings. On iOS it takes the system's colours, so it follows light and dark with the rest
 * of the phone; elsewhere it falls back to the theme.
 */
export default function Account() {
  const { email, signOut } = useAuth();
  const sync = useSyncStatus();
  const { posts, collections, loading, loadingMore } = useJournal();
  const { colors } = useTheme();
  const insets = useSafeAreaInsets();
  const ios = Platform.OS === 'ios';
  const c = {
    page: ios ? PlatformColor('systemGroupedBackground') : colors.bg,
    row: ios ? PlatformColor('secondarySystemGroupedBackground') : colors.surface,
    label: ios ? PlatformColor('label') : colors.text,
    secondary: ios ? PlatformColor('secondaryLabel') : colors.textMuted,
    tertiary: ios ? PlatformColor('tertiaryLabel') : colors.textMuted,
    separator: ios ? PlatformColor('separator') : colors.line,
    pressed: ios ? PlatformColor('systemFill') : colors.surfaceSunk,
    blue: ios ? PlatformColor('systemBlue') : colors.accentText,
    red: ios ? PlatformColor('systemRed') : colors.dangerFg,
    avatar: ios ? PlatformColor('systemGray') : colors.primary,
  };

  function handleSignOut() {
    // Signing out wipes this device's local copy, so warn if anything hasn't reached the server.
    if (sync.pending > 0) {
      confirm(`${sync.pending} change(s) haven't synced yet and will be lost. Sign out anyway?`, signOut);
    } else {
      void signOut();
    }
  }

  const initial = (email ?? '?').trim().charAt(0).toUpperCase();

  return (
    <View style={{ flex: 1, backgroundColor: c.page }}>
      <ScrollView
        contentContainerStyle={{ paddingHorizontal: SIDE, paddingTop: 56, paddingBottom: insets.bottom + 32 }}
        showsVerticalScrollIndicator={false}
      >
        {/* Who's signed in. */}
        <View style={{ alignItems: 'center', marginBottom: 28 }}>
          <View style={{ width: 88, height: 88, borderRadius: 44, backgroundColor: c.avatar, alignItems: 'center', justifyContent: 'center' }}>
            <RNText style={{ fontSize: 40, fontWeight: '500', color: colors.onBoard, includeFontPadding: false }}>{initial}</RNText>
          </View>
          <RNText style={{ marginTop: 14, fontSize: 15, lineHeight: 20, fontWeight: '500', color: c.label }}>
            {loading || loadingMore ? ' ' : `${plural(posts.length, 'Post')}, ${plural(collections.length, 'Collection')}`}
          </RNText>
          {LOCAL_ONLY ? (
            <RNText style={{ fontSize: 15, lineHeight: 20, color: c.label }}>Stored on this device only</RNText>
          ) : (
            <RNText style={{ fontSize: 15, lineHeight: 20, color: c.label }}>{describeSyncStatus(sync)}</RNText>
          )}
        </View>

        {LOCAL_ONLY ? null : (
          <>
            <Heading color={c.secondary}>Account</Heading>
            <Group color={c.row} separator={c.separator}>
              <Row label={c.label} secondary={c.secondary} title="Email" value={email ?? ''} />
            </Group>

            <Heading color={c.secondary}>Sync</Heading>
            <Group color={c.row} separator={c.separator}>
              <Row label={c.label} secondary={c.secondary} title="Status" value={describeSyncStatus(sync)} />
              <Row
                label={c.blue}
                secondary={c.secondary}
                title="Sync Now"
                pressed={c.pressed}
                onPress={() => void syncEngine.syncNow()}
                trailing={sync.state === 'syncing' ? <ActivityIndicator /> : undefined}
              />
            </Group>
            {sync.error ? <Footnote color={c.red}>{sync.error}</Footnote> : null}

            <View style={{ height: 28 }} />
            <Group color={c.row} separator={c.separator}>
              <Row label={c.red} secondary={c.secondary} title="Sign Out" pressed={c.pressed} onPress={handleSignOut} />
            </Group>
          </>
        )}
      </ScrollView>

      {/* Close, top right, as a round button. */}
      <Pressable
        onPress={() => router.dismiss()}
        accessibilityRole="button"
        accessibilityLabel="Close"
        hitSlop={8}
        style={({ pressed }) => ({
          position: 'absolute',
          top: 16,
          right: 16,
          width: 44,
          height: 44,
          borderRadius: 22,
          backgroundColor: c.row,
          alignItems: 'center',
          justifyContent: 'center',
          opacity: pressed ? 0.6 : 1,
          shadowColor: colors.board,
          shadowOpacity: 0.12,
          shadowRadius: 8,
          shadowOffset: { width: 0, height: 2 },
        })}
      >
        <Icon ios="xmark" material="close" size={17} color={c.label} />
      </Pressable>
    </View>
  );
}

/** The small grey heading above a group. */
function Heading({ children, color }: { children: string; color: ColorValue }) {
  return <RNText style={{ fontSize: 17, lineHeight: 22, fontWeight: '600', color, marginLeft: SIDE, marginBottom: 8, marginTop: 4 }}>{children}</RNText>;
}

function Footnote({ children, color }: { children: string; color: ColorValue }) {
  return <RNText style={{ fontSize: 13, lineHeight: 18, color, marginHorizontal: SIDE, marginTop: 8 }}>{children}</RNText>;
}

/** A rounded block of rows, with a thin line between them that starts in from the left. */
function Group({ children, color, separator }: { children: ReactNode; color: ColorValue; separator: ColorValue }) {
  const rows = Array.isArray(children) ? children.filter(Boolean) : [children];
  return (
    <View style={{ backgroundColor: color, borderRadius: GROUP_RADIUS, overflow: 'hidden', marginBottom: 20 }}>
      {rows.map((row, i) => (
        <View key={i}>
          {i > 0 ? <View style={{ height: 0.5, backgroundColor: separator, marginLeft: SIDE + 4, marginRight: SIDE }} /> : null}
          {row}
        </View>
      ))}
    </View>
  );
}

/** One row: its title on the left; a value (grey) or something else on the right. With `onPress` it's a button. */
function Row({
  title,
  value,
  label,
  secondary,
  pressed,
  trailing,
  onPress,
}: {
  title: string;
  value?: string;
  label: ColorValue;
  secondary: ColorValue;
  pressed?: ColorValue;
  trailing?: ReactNode;
  onPress?: () => void;
}) {
  return (
    <Pressable
      onPress={onPress}
      disabled={!onPress}
      accessibilityRole={onPress ? 'button' : undefined}
      style={({ pressed: down }) => ({
        minHeight: ROW_HEIGHT,
        paddingHorizontal: SIDE + 4,
        flexDirection: 'row',
        alignItems: 'center',
        justifyContent: 'space-between',
        gap: 12,
        backgroundColor: down && pressed ? pressed : 'transparent',
      })}
    >
      <RNText style={{ fontSize: 17, lineHeight: 22, color: label }}>{title}</RNText>
      {value ? (
        <RNText numberOfLines={1} style={{ fontSize: 17, lineHeight: 22, color: secondary, flexShrink: 1 }}>
          {value}
        </RNText>
      ) : null}
      {trailing}
    </Pressable>
  );
}
