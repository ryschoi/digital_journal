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

type AppleResult = {
  trackName?: string;
  collectionName?: string;
  artistName?: string;
  artworkUrl100?: string;
  previewUrl?: string;
};

const previews = new Map<string, Promise<string | null>>();

const plain = (s: string) =>
  s
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    // "(feat. X)" and "- Remastered 2011" don't change which song it is; a remix, live or acoustic version does.
    .replace(/[(\[]\s*(?:feat|ft|with|from)\b.*?[)\]]|\s-\s(?:feat|ft|with|remaster).*$/g, '')
    .replace(/[^\p{L}\p{N}]+/gu, ' ')
    .trim();

/**
 * The Apple Music equivalent of a song (by its title and artist), if there's a confident one: same title, and the artist
 * named in both. A near miss is left out, as a preview of the wrong song is worse than none.
 */
export function matchPreview(song: Pick<SongInfo, 'title' | 'artist'>, results: AppleResult[]): string | null {
  const title = plain(song.title);
  const artist = song.artist ? plain(song.artist.split(/,|&| and /)[0]) : '';
  if (!title) return null;
  const sameArtist = (r: AppleResult) => {
    const theirs = plain(r.artistName ?? '');
    return !artist || theirs.includes(artist) || artist.includes(theirs);
  };
  const playable = results.filter((r) => r.previewUrl && r.trackName);
  // The same title first; failing that, one title that's the other with more after it ("Song" and "Song (Live)" aren't alike,
  // but "Song" and "Song - Single Version" are), only when the artist is named in both.
  const hit =
    playable.find((r) => plain(r.trackName!) === title && sameArtist(r)) ??
    (artist ? playable.find((r) => plain(r.trackName!).startsWith(`${title} `) && !/\b(live|remix|acoustic|instrumental|karaoke|cover)\b/.test(plain(r.trackName!)) && sameArtist(r)) : undefined);
  return hit?.previewUrl ?? null;
}

/** The stores tried, after the default one, for a song the default store doesn't have (or lists under another script). */
const OTHER_STORES = ['kr', 'jp', 'gb', 'br', 'mx', 'fr', 'de'];

async function search(term: string, country?: string): Promise<AppleResult[]> {
  const res = await fetch(
    `https://itunes.apple.com/search?entity=song&limit=25&term=${encodeURIComponent(term)}${country ? `&country=${country}` : ''}`,
  );
  if (!res.ok) return [];
  return ((await res.json()) as { results?: AppleResult[] }).results ?? [];
}

async function lookUpPreview(song: Pick<SongInfo, 'url' | 'title' | 'artist'>): Promise<string | null> {
  const parsed = isAppleMusic(song.url) ? parseAppleMusicLink(song.url) : null;
  if (parsed) {
    const res = await fetch(`https://itunes.apple.com/lookup?id=${parsed.id}&country=${parsed.country}`);
    if (!res.ok) return null;
    return ((await res.json()) as { results?: AppleResult[] }).results?.[0]?.previewUrl ?? null;
  }
  // Searched in turn, the first confident match winning: the title with the first artist (a long credit list throws the
  // search off), the title alone (the artist can be spelled differently, which the match below still checks), then the same
  // in other countries' stores, which have songs the default one doesn't.
  const lead = song.artist?.split(/,|&| and /)[0]?.trim();
  const terms = [...new Set([[song.title, lead].filter(Boolean).join(' '), [song.title, song.artist].filter(Boolean).join(' '), song.title])];
  for (const country of [undefined, ...OTHER_STORES]) {
    for (const term of terms) {
      const found = matchPreview(song, await search(term, country));
      if (found) return found;
    }
  }
  return null;
}

/**
 * The ~30 second preview of a song, if it has one. Spotify no longer gives previews out, so a Spotify song is matched to
 * Apple Music's by title and artist (only those two words leave the device); an Apple Music song is looked up by its id. Done
 * when it's wanted rather than saved with the post. Remembered for the session; null when there's none, or on any failure.
 */
export function fetchPreviewUrl(song: Pick<SongInfo, 'url' | 'title' | 'artist'>): Promise<string | null> {
  const cached = previews.get(song.url);
  if (cached) return cached;
  const found = lookUpPreview(song).catch(() => null);
  // A failed lookup isn't remembered, so it's tried again next time.
  void found.then((url) => url ?? previews.delete(song.url));
  previews.set(song.url, found);
  return found;
}
