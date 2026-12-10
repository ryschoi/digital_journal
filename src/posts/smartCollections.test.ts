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

test('morning time is before noon, whatever the day', () => {
  const got = ids([post('early', new Date(2026, 5, 1, 6, 30)), post('late', new Date(2026, 5, 1, 12, 0)), post('night', new Date(2026, 5, 1, 23, 0))]);
  assert.deepEqual(got['Morning time'], ['early']);
});

test('an empty one is left out', () => {
  assert.deepEqual(smartCollections([], now), []);
});
