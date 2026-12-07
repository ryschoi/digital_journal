import assert from 'node:assert/strict';
import { test } from 'node:test';

import { chunk, photoPosts } from './bulk';
import type { Photo } from './types';

const photo = (n: number, takenAt?: number): Photo => ({ jpeg: `p${n}`, width: 1, height: 1, takenAt });

test('chunks in order', () => {
  assert.deepEqual(chunk([1, 2, 3, 4, 5], 2), [[1, 2], [3, 4], [5]]);
  assert.deepEqual(chunk([], 3), []);
});

test('together: runs of at most max, each dated by its earliest photo', () => {
  const posts = photoPosts([photo(1, 300), photo(2, 100), photo(3, 200)], 'together', 2);
  assert.equal(posts.length, 2);
  assert.deepEqual(posts.map((p) => p.date), [100, 200]);
  assert.deepEqual(posts.map((p) => (p.kind === 'photo' ? p.photos.length : 0)), [2, 1]);
});

test('each: a post per photo, in order, undated when the photo says nothing', () => {
  const posts = photoPosts([photo(1, 5), photo(2), photo(3, 7)], 'each', 10);
  assert.deepEqual(posts.map((p) => p.date), [5, undefined, 7]);
  assert.deepEqual(posts.map((p) => (p.kind === 'photo' ? p.photos[0].jpeg : '')), ['p1', 'p2', 'p3']);
});
