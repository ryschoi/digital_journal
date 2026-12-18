import assert from 'node:assert/strict';
import { test } from 'node:test';

import { framesOf, LOOK_MS } from './playback';
import type { Post } from './types';

const photo = { jpeg: '', width: 4, height: 5 };
const base = (id: string, createdAt: number) => ({ id, createdAt, updatedAt: createdAt });
const song = (title: string) => ({ url: `https://open.spotify.com/track/${title}`, title });

test('photos play oldest first, one frame each', () => {
  const posts: Post[] = [
    { ...base('b', 200), kind: 'photo', photos: [photo, photo] },
    { ...base('a', 100), kind: 'photo', photos: [photo] },
  ];
  assert.deepEqual(
    framesOf(posts).map((f) => f.key),
    ['a-0', 'b-0', 'b-1'],
  );
});

test('a collection without photos has nothing to play', () => {
  assert.deepEqual(framesOf([{ ...base('n', 1), kind: 'note', text: 'hi' }]), []);
});

test('notes come back on the photo nearest them in time, and its own note on its first photo only', () => {
  const posts: Post[] = [
    { ...base('a', 100), kind: 'photo', photos: [photo, photo], note: 'beach' },
    { ...base('b', 1000), kind: 'photo', photos: [photo] },
    { ...base('n1', 120), kind: 'note', text: 'so warm' },
    { ...base('n2', 900), kind: 'note', text: 'last night' },
    { ...base('n3', 950), kind: 'note', text: '   ' },
  ];
  const frames = framesOf(posts);
  assert.deepEqual(frames[0].words, ['beach', 'so warm']);
  assert.deepEqual(frames[1].words, []);
  assert.deepEqual(frames[2].words, ['last night']);
});

test('the song playing is the latest by then, or the first before any', () => {
  const posts: Post[] = [
    { ...base('a', 100), kind: 'photo', photos: [photo] },
    { ...base('s1', 150), kind: 'song', song: song('one') },
    { ...base('b', 200), kind: 'photo', photos: [photo], song: song('two') },
    { ...base('c', 300), kind: 'photo', photos: [photo] },
  ];
  assert.deepEqual(
    framesOf(posts).map((f) => f.song?.title),
    ['one', 'two', 'two'],
  );
});

test('more to read stays on screen longer', () => {
  const posts: Post[] = [
    { ...base('a', 100), kind: 'photo', photos: [photo] },
    { ...base('b', 200), kind: 'photo', photos: [photo], note: 'a long while by the water, watching the boats' },
  ];
  const [quiet, wordy] = framesOf(posts);
  assert.equal(quiet.ms, LOOK_MS);
  assert.ok(wordy.ms > LOOK_MS);
});
