/**
 * Spotify and Apple Music share links → title, artist and artwork. Uses public
 * pages and Apple's public lookup API, so no account is needed. Only the link
 * the user pasted (or its Apple Music id) is sent.
 */
export type SongInfo = { url: string; title: string; artist?: string; artworkUrl?: string };

const SPOTIFY = /https?:\/\/(open\.spotify\.com|spotify\.link)\/\S+/i;
const APPLE_MUSIC = /https?:\/\/(music|itunes)\.apple\.com\/\S+/i;

/** Finds a Spotify or Apple Music link in pasted text (share sheets often add extra words). */
export function findSongLink(text: string): string | null {
  return text.match(SPOTIFY)?.[0] ?? text.match(APPLE_MUSIC)?.[0] ?? null;
}

/**
 * The music apps offered when adding a song, to go and copy a link from. Their web addresses open the app when it's
 * installed. Only Spotify for now: Apple Music's button is hidden, though its links still work when pasted.
 */
export const SONG_APPS = [
  { label: 'Open Spotify', url: 'https://open.spotify.com' },
  // { label: 'Open Apple Music', url: 'https://music.apple.com' },
];

export const isAppleMusic = (url: string) => APPLE_MUSIC.test(url);

const decode = (s: string) =>
  s
    .replace(/&amp;/g, '&')
    .replace(/&quot;/g, '"')
    .replace(/&#x27;|&#39;/g, "'")
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>');

export function readMeta(html: string, name: string): string | undefined {
  const m = html.match(new RegExp(`<meta (?:name|property)="${name}" content="([^"]*)"`));
  return m ? decode(m[1]) : undefined;
}

export function fetchSongInfo(link: string): Promise<SongInfo> {
  return isAppleMusic(link) ? fetchAppleMusicInfo(link) : fetchSpotifyInfo(link);
}

async function fetchSpotifyInfo(link: string): Promise<SongInfo> {
  // Follows spotify.link short links to the open.spotify.com page.
  const res = await fetch(link, { headers: { 'User-Agent': 'Mozilla/5.0' } });
  if (!res.ok) throw new Error("Couldn't load that Spotify link.");
  const html = await res.text();
  const url = (res.url || link).split('?')[0];
  const title = readMeta(html, 'og:title');
  if (!title) throw new Error("That doesn't look like a Spotify song, album or playlist.");
  // og:description is "Artist · Album · Song · Year" for songs.
  const artist = readMeta(html, 'music:musician_description') ?? readMeta(html, 'og:description')?.split(' · ')[0];
  return { url, title, artist, artworkUrl: readMeta(html, 'og:image') };
}

/**
 * The store country and id in an Apple Music link. A song shared from an album
 * is `/us/album/name/123?i=456` (the song is 456); a song on its own is `/us/song/name/456`.
 */
export function parseAppleMusicLink(link: string): { country: string; id: string } | null {
  const m = link.match(/apple\.com\/([a-z]{2})\/(?:album|song|music-video)\/(?:[^/?#]+\/)?(\d+)/i);
  if (!m) return null;
  const song = link.match(/[?&]i=(\d+)/);
  return { country: m[1].toLowerCase(), id: song?.[1] ?? m[2] };
}

async function fetchAppleMusicInfo(link: string): Promise<SongInfo> {
  const parsed = parseAppleMusicLink(link);
  if (!parsed) throw new Error("That doesn't look like an Apple Music song or album.");
  const res = await fetch(`https://itunes.apple.com/lookup?id=${parsed.id}&country=${parsed.country}`);
  if (!res.ok) throw new Error("Couldn't load that Apple Music link.");
  const result = ((await res.json()) as { results?: AppleResult[] }).results?.[0];
  const title = result?.trackName ?? result?.collectionName;
  if (!result || !title) throw new Error("Couldn't find that song on Apple Music.");
  // Artwork comes as a 100pt thumbnail; the same URL serves larger sizes.
  const artworkUrl = result.artworkUrl100?.replace(/\/\d+x\d+bb\./, '/600x600bb.');
  // Drop tracking params, keeping ?i= so the link still opens the song, not its album.
  const base = link.split(/[?#]/)[0];
  const song = link.match(/[?&]i=(\d+)/)?.[1];
  return { url: song ? `${base}?i=${song}` : base, title, artist: result.artistName, artworkUrl };
}

type AppleResult = { trackName?: string; collectionName?: string; artistName?: string; artworkUrl100?: string };
