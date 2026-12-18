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

/** How long the app's previews have to be quiet before the user's own music is let back in (see `report`). */
const LET_GO_MS = 1000;

/** What each screen's previews are doing (see `report`), and whether they've paused the user's own music. */
const screens = new Map<symbol, { loud: boolean; going: boolean }>();
let pausedOthers = false;
let mode: 'mixWithOthers' | 'doNotMixPersistent' | null = null;
let letGo: ReturnType<typeof setTimeout> | undefined;

function setMode(to: 'mixWithOthers' | 'doNotMixPersistent') {
  if (mode === to) return;
  mode = to;
  void setAudioModeAsync({ playsInSilentMode: true, interruptionMode: to });
}

/**
 * Says what one screen's previews are doing (null once it's gone), and sets how the app's sound sits with the user's own
 * music (Spotify etc.) from all of them together. Until a preview is really heard (playing, past its start, not muted) the
 * app mixes with it, so a preview still loading, one that never loads, or one going silently while muted leaves it playing.
 * Once one is heard their music pauses rather than ducking, and stays paused (persistent: it isn't told it can carry on)
 * while anything of the app's is still going, even muted. Only once everything has stopped for a moment does the app go back
 * to mixing; waiting means the session has been let go first, so their music still isn't told to carry on.
 */
function report(id: symbol, now: { loud: boolean; going: boolean } | null) {
  if (now) screens.set(id, now);
  else screens.delete(id);
  const all = [...screens.values()];
  clearTimeout(letGo);
  if (all.some((s) => s.loud)) {
    pausedOthers = true;
    setMode('doNotMixPersistent');
  } else if (!pausedOthers) setMode('mixWithOthers');
  else if (!all.some((s) => s.going))
    letGo = setTimeout(() => {
      pausedOthers = false;
      setMode('mixWithOthers');
    }, LET_GO_MS);
}

type OnAir = { player: AudioPlayer; preview: string; song: SongInfo };

/**
 * Starts a song's preview on whichever player isn't on air, fading in as what was on air fades out; or, with `ms` 0, a
 * straight cut: what was on air stops and the new one starts at full volume.
 */
function crossfade(old: OnAir | null, first: AudioPlayer, second: AudioPlayer, song: SongInfo, preview: string, loop: boolean, ms: number, level: number): OnAir {
  const next = old?.player === first ? second : first;
  if (ms <= 0) {
    if (old) {
      setVolume(old.player, 0);
      old.player.pause();
    }
    setVolume(next, level);
  } else next.volume = 0;
  next.replace(preview);
  next.play();
  next.loop = loop;
  if (ms > 0) {
    ramp(next, level, ms);
    if (old) ramp(old.player, 0, ms, () => old.player.pause());
  }
  return { player: next, preview, song };
}

/** Whether what's on air is really sounding: not paused by the system, or ended without anything following it. */
const sounding = (now: OnAir | null) => !!now && now.player.playing;

/** A photo on a tour whose song is held back (see usePreview), and which photo (`focus`) it is, so reaching another lets go of it. */
type Held = { focus: string | null; url: string };
const holding = (h: Held | null, f: string | null, u: string | undefined) => !!h && h.focus === f && h.url === u;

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
 * after the last, skipping songs with no preview, and first those that haven't played yet this round), unless the photo in focus has its own song coming in. So that a photo's song
 * only ever starts once that photo's in focus, `soundtrack` on the map leaves out the songs its photos play themselves; with
 * nothing else in it, a song that ends with no song of its own in focus starts over. On a tour each song gets one turn a round:
 * a photo whose song has already played this round doesn't cut in until every other song has had its turn.
 *
 * With `single` (the feed, one post at a time) a song is only ever the post's own, and a post with none stops the music: it starts over when it ends instead of going
 * on to the soundtrack, and swapping to another post's is a quick cut rather than a long crossfade.
 *
 * `muted` keeps everything going but silent, so unmuting carries on from where it's got to.
 *
 * `cut`: `song` was picked by hand (tapped in the liner notes), so it cuts straight in rather than crossfading. Songs the
 * soundtrack goes on to by itself afterwards still crossfade.
 *
 * Says how the focused song's preview is going (null with no song), and which song is on air, if any. Plays even with the
 * ringer off, as music does; the user's own music only pauses once a preview is really heard (see `report`).
 */
export function usePreview(
  song: SongInfo | null | undefined,
  active: boolean,
  soundtrack: SongInfo[],
  touring = false,
  focus: string | null = null,
  single = false,
  muted = false,
  cut = false,
): { state: PreviewState | null; playing: SongInfo | null } {
  const first = useAudioPlayer(null);
  const second = useAudioPlayer(null);
  const firstStatus = useAudioPlayerStatus(first);
  const secondStatus = useAudioPlayerStatus(second);
  const url = song?.url;
  // What's on air, in state for what's shown and in a ref for what's checked once an answer comes back.
  const [air, setAirState] = useState<OnAir | null>(null);
  const onAir = useRef<OnAir | null>(null);
  // The songs that have had their turn this round of a tour, so none comes round again before the rest have played.
  const heard = useRef(new Set<string>());
  const setAir = useCallback((now: OnAir | null) => {
    onAir.current = now;
    setAirState(now);
    if (now) heard.current.add(now.song.url);
  }, []);
  // A photo in focus on a tour whose song has already had its turn this round: it doesn't cut in, and what's on air plays on.
  const [held, setHeldState] = useState<Held | null>(null);
  const heldRef = useRef<Held | null>(null);
  const setHeld = useCallback((now: Held) => {
    heldRef.current = now;
    setHeldState(now);
  }, []);
  // Which song's preview was looked up, and whether it had one.
  const [found, setFoundState] = useState<{ url: string; has: boolean } | null>(null);
  const foundRef = useRef<{ url: string; has: boolean } | null>(null);
  const setFound = useCallback((now: { url: string; has: boolean }) => {
    foundRef.current = now;
    setFoundState(now);
  }, []);
  const advancing = useRef(false);
  const latest = useRef({ active, soundtrack, single, muted, url, focus });
  useEffect(() => {
    latest.current = { active, soundtrack, single, muted, url, focus };
    // Going between the map and the feed, what's on air starts over when it ends, or doesn't, to match. So does a song that's the
    // focused photo's own, on the map: it plays for as long as the photo's in focus, not on to the soundtrack.
    setLoop(onAir.current, single || (!!url && onAir.current?.song.url === url));
  });

  /**
   * Whether the photo in focus has a song of its own that's playing or about to (its preview found, or still being looked
   * for). The soundtrack doesn't go on to anything else meanwhile: the photo's own song is the one that comes in.
   */
  const ownSong = useCallback(() => {
    const { url: own, focus: at } = latest.current;
    if (!own || holding(heldRef.current, at, own)) return false;
    const known = foundRef.current;
    return known?.url !== own || known.has;
  }, []);

  /**
   * Crossfades into the first of `order` that has a preview, unless what's on air is no longer `from` (or it's stopped), or a
   * photo with a song of its own has come into focus while looking (its song comes in instead, rather than another first).
   */
  const playFirst = useCallback(
    async (order: SongInfo[], from: OnAir | null) => {
      for (const next of order) {
        const preview = await fetchPreviewUrl(next);
        if (onAir.current !== from || !latest.current.active || ownSong()) return;
        // A song with nothing to play has had its turn too, so it doesn't hold up the round.
        if (!preview) {
          heard.current.add(next.url);
          continue;
        }
        setAir(crossfade(from, first, second, next, preview, latest.current.single, FADE_IN_MS, latest.current.muted ? 0 : VOLUME));
        return;
      }
    },
    [first, second, setAir, ownSong],
  );

  // How this screen's previews stand with the user's own music (see `report`): sounding out loud, or only still going.
  const [id] = useState(() => Symbol('preview'));
  const onAirStatus = air?.player === first ? firstStatus : air?.player === second ? secondStatus : null;
  const going = firstStatus.playing || secondStatus.playing;
  const heardNow = !muted && !!onAirStatus?.playing && onAirStatus.currentTime > 0;
  useEffect(() => report(id, { loud: heardNow, going }), [id, heardNow, going]);
  useEffect(() => () => report(id, null), [id]);

  useEffect(() => {
    return () => {
      for (const player of [first, second]) clearInterval(ramps.get(player));
    };
  }, [first, second]);

  // A tour starts a new round: every song gets its turn again.
  useEffect(() => {
    if (touring) heard.current = new Set(onAir.current ? [onAir.current.song.url] : []);
  }, [touring]);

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
      // On a tour, a photo whose song has already had its turn this round leaves what's on air playing, so the songs that
      // haven't get theirs.
      if (touring && !single && heard.current.has(url) && sounding(onAir.current) && onAir.current?.song.url !== url) {
        setHeld({ focus, url });
        return;
      }
      // The same preview again (back on a photo with the song that never stopped).
      if (onAir.current?.preview === preview && sounding(onAir.current)) {
        setAir({ ...onAir.current, song });
        return;
      }
      setAir(crossfade(onAir.current, first, second, song, preview, single, cut ? 0 : single ? QUICK_MS : FADE_IN_MS, muted ? 0 : VOLUME));
    });
    return () => {
      // Not stopping what's playing: it goes on until the next is ready, or until it's told to fade out.
      stale = true;
      clearTimeout(hush);
    };
    // The song's link is what decides which preview it is, not the object it comes in.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [url, focus, active, touring, single, first, second, setAir, setFound, setHeld, playFirst]);

  // Muting silences what's on air at once, and unmuting brings it straight back; it keeps playing meanwhile.
  useEffect(() => {
    const now = onAir.current;
    if (now) setVolume(now.player, muted ? 0 : VOLUME);
  }, [muted]);

  // When the preview on air is nearly over, on to the next song of the soundtrack that has one. Not while the photo in focus
  // has a song of its own: that one's either on air already (and goes round) or about to come in.
  const status = onAirStatus;
  const isHeld = holding(held, focus, url);
  const ownComing = !!url && !isHeld && (found?.url !== url || found.has);
  const ending = !single && !ownComing && !!status && status.duration > 0 && (status.didJustFinish || status.currentTime >= status.duration - END_LEAD_S);
  useEffect(() => {
    const now = onAir.current;
    if (!ending || !now || advancing.current || !latest.current.active) return;
    advancing.current = true;
    void (async () => {
      const songs = dedupe(latest.current.soundtrack);
      const at = songs.findIndex((s) => s.url === now.song.url);
      // Each of the others in turn, round to the first, and last the song itself again (a soundtrack of one goes round). A
      // song that isn't in the soundtrack (a photo's own, on the map) goes round itself once there's nothing else.
      const round = at < 0 ? [...songs, now.song] : [...songs.slice(at + 1), ...songs.slice(0, at + 1)];
      // Those that haven't had their turn this round first; once every one has, a new round starts.
      const waiting = round.filter((s) => !heard.current.has(s.url));
      if (!waiting.length) heard.current = new Set([now.song.url]);
      await playFirst([...waiting, ...round], now);
      advancing.current = false;
    })();
  }, [ending, playFirst]);

  const playingNow = air?.song ?? null;
  const state: PreviewState | null = !url || !active || isHeld ? null : found?.url !== url ? 'loading' : !found.has ? 'none' : playingNow?.url === url ? 'playing' : 'loading';
  // In the feed with no song on the post, nothing's playing, whatever's left in `air` from before.
  return { state, playing: active && !(single && !song) ? playingNow : null };
}
