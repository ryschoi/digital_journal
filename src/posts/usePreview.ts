import { type AudioPlayer, setAudioModeAsync, useAudioPlayer, useAudioPlayerStatus } from 'expo-audio';
import { useCallback, useEffect, useRef, useState } from 'react';

import { fetchPreviewUrl, type SongInfo } from './song';

/** Previews are a taste of the song behind the photo, so they sit under anything else making sound. */
const VOLUME = 0.8;
/** How long a preview takes to come in, to go out, and (when one hands over to the next) both at once. */
const FADE_IN_MS = 2400;
const FADE_OUT_MS = 1800;
const TICK_MS = 30;
/** How long before a preview ends the next one starts coming in, so they overlap rather than leaving a gap. */
/** Between posts in the feed, a swipe to the next song is nearly a cut: just enough to take the edge off it. */
const QUICK_MS = 200;
/** In the feed, going to a post with no song stops the music, quickly. */
const STOP_MS = 400;
const END_LEAD_S = FADE_IN_MS / 1000 + 0.3;

/** `loading`: finding the preview; `playing`; `none`: this song has no preview to be had. */
export type PreviewState = 'loading' | 'playing' | 'none';

const ramps = new WeakMap<AudioPlayer, ReturnType<typeof setInterval>>();

/**
 * Moves a player's volume to `to` over `ms` (replacing any ramp it's in the middle of), then calls `done`. Going up it follows a
 * quarter sine, going to nothing a quarter cosine, both eased at either end: one coming in as another goes out keeps the same
 * loudness all the way across (their squares add to one), instead of dipping in the middle, and neither starts or stops with a
 * jolt.
 */
function ramp(player: AudioPlayer, to: number, ms: number, done?: () => void) {
  clearInterval(ramps.get(player));
  const from = player.volume;
  const start = Date.now();
  const id = setInterval(() => {
    const t = Math.min(1, (Date.now() - start) / ms);
    const u = (t * t * (3 - 2 * t) * Math.PI) / 2;
    player.volume = to > from ? from + (to - from) * Math.sin(u) : from * Math.cos(u);
    if (t < 1) return;
    player.volume = to;
    clearInterval(id);
    ramps.delete(player);
    done?.();
  }, TICK_MS);
  ramps.set(player, id);
}

/** Sets a player's volume at once (muting and unmuting are immediate, not faded), dropping any ramp it's in the middle of. */
function setVolume(player: AudioPlayer, to: number) {
  clearInterval(ramps.get(player));
  ramps.delete(player);
  player.volume = to;
}

type OnAir = { player: AudioPlayer; preview: string; song: SongInfo };

/** Starts a song's preview on whichever player isn't on air, fading in as what was on air fades out. */
function crossfade(old: OnAir | null, first: AudioPlayer, second: AudioPlayer, song: SongInfo, preview: string, loop: boolean, ms: number, level: number): OnAir {
  const next = old?.player === first ? second : first;
  next.volume = 0;
  next.replace(preview);
  next.play();
  next.loop = loop;
  ramp(next, level, ms);
  if (old) ramp(old.player, 0, ms, () => old.player.pause());
  return { player: next, preview, song };
}

/** Whether what's on air is really sounding: not paused by the system, or ended without anything following it. */
const sounding = (now: OnAir | null) => !!now && now.player.playing;

/** A soundtrack with each song once, in order. */
const dedupe = (songs: SongInfo[]) => songs.filter((s, i, all) => all.findIndex((o) => o.url === s.url) === i);

/** Sets whether what's on air starts over when it ends. */
function setLoop(now: OnAir | null, on: boolean) {
  if (now) now.player.loop = on;
}

/** Fades what's on air out. */
function fadeOut(now: OnAir | null, ms = FADE_OUT_MS) {
  if (now) ramp(now.player, 0, ms, () => now.player.pause());
}

/**
 * Plays previews of the songs behind photos, one after another, as a collection's map moves from photo to photo.
 *
 * `song` is the song of the photo in focus: a new one fades in as the one before fades out, while a photo with no song
 * (`undefined`) leaves what's playing playing (except with `single`, below). `focus` says which photo that is: reaching another, even one with the same song as
 * the last, checks again that its song is the one on air, as the soundtrack may have gone on from it meanwhile. Everything fades out once `active` is false (nothing in focus, or the map
 * left). A tour that starts (`touring`) with nothing playing starts the soundtrack from its first song that has a preview,
 * whether or not the photo it's on has a song. When a preview comes to its end it fades into the next song of `soundtrack` (oldest first, round to the first again
 * after the last, skipping songs with no preview).
 *
 * With `single` (the feed, one post at a time) a song is only ever the post's own, and a post with none stops the music: it starts over when it ends instead of going
 * on to the soundtrack, and swapping to another post's is a quick cut rather than a long crossfade.
 *
 * `muted` keeps everything going but silent, so unmuting carries on from where it's got to.
 *
 * Says how the focused song's preview is going (null with no song), and which song is on air, if any. Plays even with the
 * ringer off, as music does, but lets what the user is already listening to carry on.
 */
export function usePreview(
  song: SongInfo | null | undefined,
  active: boolean,
  soundtrack: SongInfo[],
  touring = false,
  focus: string | null = null,
  single = false,
  muted = false,
): { state: PreviewState | null; playing: SongInfo | null } {
  const first = useAudioPlayer(null);
  const second = useAudioPlayer(null);
  const firstStatus = useAudioPlayerStatus(first);
  const secondStatus = useAudioPlayerStatus(second);
  const url = song?.url;
  // What's on air, in state for what's shown and in a ref for what's checked once an answer comes back.
  const [air, setAirState] = useState<OnAir | null>(null);
  const onAir = useRef<OnAir | null>(null);
  const setAir = useCallback((now: OnAir | null) => {
    onAir.current = now;
    setAirState(now);
  }, []);
  // Which song's preview was looked up, and whether it had one.
  const [found, setFound] = useState<{ url: string; has: boolean } | null>(null);
  const advancing = useRef(false);
  const latest = useRef({ active, soundtrack, single, muted, url });
  useEffect(() => {
    latest.current = { active, soundtrack, single, muted, url };
    // Going between the map and the feed, what's on air starts over when it ends, or doesn't, to match. So does a song that's the
    // focused photo's own, on the map: it plays for as long as the photo's in focus, not on to the soundtrack.
    setLoop(onAir.current, single || (!!url && onAir.current?.song.url === url));
  });

  /** Crossfades into the first of `order` that has a preview, unless what's on air is no longer `from` (or it's stopped). */
  const playFirst = useCallback(
    async (order: SongInfo[], from: OnAir | null) => {
      for (const next of order) {
        const preview = await fetchPreviewUrl(next);
        if (onAir.current !== from || !latest.current.active) return;
        if (!preview) continue;
        setAir(crossfade(from, first, second, next, preview, latest.current.single, FADE_IN_MS, latest.current.muted ? 0 : VOLUME));
        return;
      }
    },
    [first, second, setAir],
  );

  useEffect(() => {
    // Muted, leave the user's own music at full volume instead of ducking it.
    void setAudioModeAsync({ playsInSilentMode: true, interruptionMode: muted ? 'mixWithOthers' : 'duckOthers' });
  }, [muted]);

  useEffect(() => {
    return () => {
      for (const player of [first, second]) clearInterval(ramps.get(player));
    };
  }, [first, second]);

  useEffect(() => {
    if (!active) {
      // One post's song at a time (the Songs page, the feed): leaving cuts it off at once. On the map it fades.
      if (single && onAir.current) {
        setVolume(onAir.current.player, 0);
        onAir.current.player.pause();
      } else fadeOut(onAir.current);
      onAir.current = null;
      return;
    }
    // A photo with no song: what's playing carries on. A tour that starts on one with nothing playing starts the soundtrack.
    if (!song || !url) {
      // In the feed, a post with no song has no music: what was playing stops.
      if (single) {
        fadeOut(onAir.current, STOP_MS);
        onAir.current = null;
        return;
      }
      if (touring && !sounding(onAir.current)) void playFirst(dedupe(latest.current.soundtrack), onAir.current);
      return;
    }
    let stale = false;
    // Finding the new song's preview can take a moment; in the feed, what was on air for the last post goes quiet if it does,
    // rather than playing on under a song it isn't.
    const hush = setTimeout(() => {
      if (single && onAir.current && onAir.current.song.url !== url) {
        fadeOut(onAir.current, STOP_MS);
        setAir(null);
      }
    }, 250);
    void fetchPreviewUrl(song).then((preview) => {
      clearTimeout(hush);
      if (stale) return;
      setFound({ url, has: preview !== null });
      if (!preview) {
        // A song with nothing to play is like a photo with no song: on the map what's playing carries on, while in the feed
        // (a post's own song, or nothing) the music stops.
        if (single) {
          fadeOut(onAir.current, STOP_MS);
          setAir(null);
        }
        return;
      }
      // The same preview again (back on a photo with the song that never stopped).
      if (onAir.current?.preview === preview && sounding(onAir.current)) {
        setAir({ ...onAir.current, song });
        return;
      }
      setAir(crossfade(onAir.current, first, second, song, preview, single, single ? QUICK_MS : FADE_IN_MS, muted ? 0 : VOLUME));
    });
    return () => {
      // Not stopping what's playing: it goes on until the next is ready, or until it's told to fade out.
      stale = true;
      clearTimeout(hush);
    };
    // The song's link is what decides which preview it is, not the object it comes in.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [url, focus, active, touring, single, first, second, setAir, playFirst]);

  // Muting silences what's on air at once, and unmuting brings it straight back; it keeps playing meanwhile.
  useEffect(() => {
    const now = onAir.current;
    if (now) setVolume(now.player, muted ? 0 : VOLUME);
  }, [muted]);

  // When the preview on air is nearly over, on to the next song of the soundtrack that has one.
  const status = air?.player === first ? firstStatus : air?.player === second ? secondStatus : null;
  const ending = !single && !(url && air?.song.url === url) && !!status && status.duration > 0 && (status.didJustFinish || status.currentTime >= status.duration - END_LEAD_S);
  useEffect(() => {
    const now = onAir.current;
    if (!ending || !now || advancing.current || !latest.current.active) return;
    advancing.current = true;
    void (async () => {
      const songs = dedupe(latest.current.soundtrack);
      const at = songs.findIndex((s) => s.url === now.song.url);
      // Each of the others in turn, round to the first, and last the song itself again (a soundtrack of one goes round).
      await playFirst([...songs.slice(at + 1), ...songs.slice(0, at + 1)], now);
      advancing.current = false;
    })();
  }, [ending, playFirst]);

  const playingNow = air?.song ?? null;
  const state: PreviewState | null = !url || !active ? null : found?.url !== url ? 'loading' : !found.has ? 'none' : playingNow?.url === url ? 'playing' : 'loading';
  // In the feed with no song on the post, nothing's playing, whatever's left in `air` from before.
  return { state, playing: active && !(single && !song) ? playingNow : null };
}
