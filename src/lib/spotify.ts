import { AuthRequest, exchangeCodeAsync, makeRedirectUri, refreshAsync, type DiscoveryDocument } from 'expo-auth-session';
import { Platform } from 'react-native';

import type { SongInfo } from '@/posts/song';

/**
 * "Now playing" from Spotify, so a song can be posted without copying its link.
 * Signs in to Spotify (PKCE, no secret) asking only to read the current track,
 * then asks Spotify's API what's playing. Only Spotify sees the request; the
 * song itself is posted like any other, inside the encrypted blob.
 *
 * Needs EXPO_PUBLIC_SPOTIFY_CLIENT_ID, and the redirect URI below added to the
 * app in the Spotify developer dashboard. iOS and Android only for now: web
 * would need its own redirect page.
 */
const CLIENT_ID = process.env.EXPO_PUBLIC_SPOTIFY_CLIENT_ID;
export const SPOTIFY_ENABLED = !!CLIENT_ID && Platform.OS !== 'web';

const DISCOVERY: DiscoveryDocument = {
  authorizationEndpoint: 'https://accounts.spotify.com/authorize',
  tokenEndpoint: 'https://accounts.spotify.com/api/token',
};
const SCOPES = ['user-read-currently-playing'];
// journal://spotify-auth in a build; exp://<your computer>:8081/--/spotify-auth in Expo Go.
export const SPOTIFY_REDIRECT_URI = makeRedirectUri({ scheme: 'journal', path: 'spotify-auth' });

// localStorage is SQLite-backed on native (see authStorage.native.ts), like the Supabase session.
const TOKEN_KEY = 'spotify-token';
type Token = { accessToken: string; refreshToken?: string; expiresAt: number };

function loadToken(): Token | null {
  const raw = localStorage.getItem(TOKEN_KEY);
  return raw ? (JSON.parse(raw) as Token) : null;
}

function saveToken(t: { accessToken: string; refreshToken?: string; expiresIn?: number }, previous?: Token | null) {
  const token: Token = {
    accessToken: t.accessToken,
    // Spotify doesn't always send a new refresh token; the old one still works then.
    refreshToken: t.refreshToken ?? previous?.refreshToken,
    expiresAt: Date.now() + (t.expiresIn ?? 3600) * 1000,
  };
  localStorage.setItem(TOKEN_KEY, JSON.stringify(token));
  return token;
}

export const isSpotifyConnected = () => loadToken() !== null;
export const disconnectSpotify = () => localStorage.removeItem(TOKEN_KEY);

/** Opens Spotify's sign-in. Resolves false if the user backs out. */
async function connect(): Promise<boolean> {
  // In Expo Go this changes with the network or tunnel, and must be added to the Spotify dashboard to match.
  if (__DEV__) console.log(`Spotify redirect URI: ${SPOTIFY_REDIRECT_URI}`);
  const request = new AuthRequest({ clientId: CLIENT_ID!, scopes: SCOPES, redirectUri: SPOTIFY_REDIRECT_URI });
  const result = await request.promptAsync(DISCOVERY);
  if (result.type !== 'success') {
    if (__DEV__ && result.type === 'error') console.log('Spotify sign-in error', result.params);
    if (result.type === 'error') throw new Error(result.error?.message ?? "Couldn't sign in to Spotify.");
    return false;
  }
  const token = await exchangeCodeAsync(
    {
      clientId: CLIENT_ID!,
      code: result.params.code,
      redirectUri: SPOTIFY_REDIRECT_URI,
      extraParams: { code_verifier: request.codeVerifier! },
    },
    DISCOVERY,
  );
  saveToken(token);
  return true;
}

/** A token that works now, refreshing it if it's (nearly) expired. Null if not signed in. */
async function accessToken(): Promise<string | null> {
  const token = loadToken();
  if (!token) return null;
  if (token.expiresAt - Date.now() > 60_000) return token.accessToken;
  if (!token.refreshToken) return null;
  try {
    const fresh = await refreshAsync({ clientId: CLIENT_ID!, refreshToken: token.refreshToken }, DISCOVERY);
    return saveToken(fresh, token).accessToken;
  } catch {
    // Revoked from Spotify's side; sign in again.
    disconnectSpotify();
    return null;
  }
}

type Track = {
  name: string;
  artists?: { name: string }[];
  album?: { images?: { url: string; width: number }[] };
  external_urls?: { spotify?: string };
};

/**
 * The song playing on Spotify right now, signing in first if needed.
 * Resolves null if the user backs out of signing in. Rejects with a message to show if nothing's playing.
 */
export async function spotifyNowPlaying(): Promise<SongInfo | null> {
  return (await spotifyPlayback())?.song ?? null;
}

/** As spotifyNowPlaying, with whether it's playing right now (`isPlaying`) or paused. */
export async function spotifyPlayback(): Promise<{ song: SongInfo; isPlaying: boolean } | null> {
  let token = await accessToken();
  if (!token) {
    if (!(await connect())) return null;
    token = await accessToken();
  }
  const res = await fetch('https://api.spotify.com/v1/me/player/currently-playing', {
    headers: { Authorization: `Bearer ${token}` },
  });
  if (res.status === 401) {
    disconnectSpotify();
    throw new Error('Spotify signed you out. Try again to sign back in.');
  }
  if (res.status === 204) throw new Error("Nothing's playing on Spotify right now.");
  if (!res.ok) throw new Error("Couldn't reach Spotify.");
  const { item, currently_playing_type, is_playing } = (await res.json()) as {
    item: Track | null;
    currently_playing_type?: string;
    is_playing?: boolean;
  };
  // Podcasts and ads come back without a track.
  if (!item || currently_playing_type !== 'track') throw new Error("That isn't a song. Play a song on Spotify and try again.");
  const url = item.external_urls?.spotify;
  if (!url) throw new Error("Couldn't get a link for that song.");
  // Images come largest first.
  return {
    song: { url, title: item.name, artist: item.artists?.map((a) => a.name).join(', '), artworkUrl: item.album?.images?.[0]?.url },
    isPlaying: !!is_playing,
  };
}
