import assert from 'node:assert/strict';
import { test } from 'node:test';

import { smartCollections } from './smartCollections';
import type { Post } from './types';

const post = (id: string, at: Date): Post => ({ id, createdAt: at.getTime(), updatedAt: at.getTime(), kind: 'note', text: id }) as unknown as Post;
const now = new Date(2026, 11, 10, 15, 0);
const ids = (posts: Post[]) => Object.fromEntries(smartCollections(posts, now).map((c) => [c.name, c.postIds]));

test('this past week and month go by how long ago', () => {
  const got = ids([post('today', new Date(2026, 11, 10, 14)), post('lastWeek', new Date(2026, 11, 2, 14)), post('old', new Date(2026, 9, 1, 14))]);
  assert.deepEqual(got['This past week'], ['today']);
  assert.deepEqual(got['This past month'], ['today', 'lastWeek']);
});

const photo = (id: string, at: Date): Post =>
  ({ id, createdAt: at.getTime(), updatedAt: at.getTime(), kind: 'photo', photos: [{ jpeg: '', width: 1, height: 1 }] }) as unknown as Post;
const covers = (posts: Post[]) => Object.fromEntries(smartCollections(posts, now).map((c) => [c.name, c.cover?.postId]));

test('the past month\'s cover is from before this past week', () => {
  const got = covers([photo('today', new Date(2026, 11, 10, 14)), photo('yesterday', new Date(2026, 11, 9, 14)), photo('lastWeek', new Date(2026, 11, 1, 14))]);
  assert.equal(got['This past week'], 'today');
  assert.equal(got['This past month'], 'lastWeek');
});

test('with nothing from before the week, the month still shows another picture', () => {
  const got = covers([photo('today', new Date(2026, 11, 10, 14)), photo('yesterday', new Date(2026, 11, 9, 14))]);
  assert.equal(got['This past week'], 'today');
  assert.equal(got['This past month'], 'yesterday');
});

test('an empty one is left out', () => {
  assert.deepEqual(smartCollections([], now), []);
});
