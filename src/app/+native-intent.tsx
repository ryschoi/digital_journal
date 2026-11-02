import type { NativeIntent } from 'expo-router';

/**
 * Spotify's sign-in comes back to journal://spotify-auth. expo-auth-session reads
 * that link itself, so the app stays where it was instead of opening a missing screen.
 */
export const redirectSystemPath: NativeIntent['redirectSystemPath'] = ({ path }) => (path.includes('spotify-auth') ? null : path);
