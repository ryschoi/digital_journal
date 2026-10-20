/**
 * Spotify share links → title, artist and artwork. Uses Spotify's public pages,
 * so no Spotify account is needed. Only the link the user pasted is sent.
 */
export type SpotifyInfo = { url: string; title: string; artist?: string; artworkUrl?: string };

const LINK = /https?:\/\/(open\.spotify\.com|spotify\.link)\/\S+/i;

/** Finds a Spotify link in pasted text (share sheets often add extra words). */
export function findSpotifyLink(text: string): string | null {
  return text.match(LINK)?.[0] ?? null;
}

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

export async function fetchSpotifyInfo(link: string): Promise<SpotifyInfo> {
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
