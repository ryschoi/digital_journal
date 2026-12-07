import assert from 'node:assert/strict';
import { test } from 'node:test';

import { spreadSongs } from './spreadSongs';

const photos = (...ids: string[]) => ids.map((postId) => ({ postId }));
const ids = (items: { postId: string }[]) => items.map((i) => i.postId).join('');

test('spreads songs out among the photos without one', () => {
  const songs: Record<string, string> = { a: 's1', b: 's2', c: 's3' };
  const out = spreadSongs(photos('a', 'b', 'c', 'x', 'y', 'z', 'u', 'v', 'w'), (id) => songs[id]);
  assert.equal(out.length, 9);
  // No two song posts in a row, and none first.
  const isSong = out.map((o) => o.postId in songs);
  assert.equal(isSong[0], false);
  assert.ok(isSong.every((s, i) => !(s && isSong[i - 1])));
  assert.deepEqual(out.map((o) => o.postId).filter((id) => id in songs), ['a', 'b', 'c']);
});

test('keeps a post\'s photos together, and posts with the same song', () => {
  const out = spreadSongs(
    [{ postId: 'a' }, { postId: 'a' }, { postId: 'x' }, { postId: 'b' }, { postId: 'y' }, { postId: 'z' }],
    (id) => (id === 'a' || id === 'b' ? 'same' : undefined),
  );
  assert.equal(ids(out).replace(/x|y|z/g, ''), 'aab');
  assert.ok(ids(out).includes('aab'));
});

test('leaves the order alone with no songs, or only songs', () => {
  assert.equal(ids(spreadSongs(photos('a', 'b', 'c'), () => undefined)), 'abc');
  assert.equal(ids(spreadSongs(photos('a', 'b', 'c'), (id) => id)), 'abc');
});
