import assert from 'node:assert/strict';
import { test } from 'node:test';

import { byDay, dayKey, parseDayKey } from './days';
import { postsFromDay, postsFromOld, type DayContent } from './legacy';
import type { Post } from './types';

const at = (day: string, hour: number) => parseDayKey(day).getTime() + hour * 60 * 60 * 1000;

const board: DayContent = {
  day: '2026-10-20',
  widgets: [
    { id: 'song', kind: 'spotify', url: 'https://open.spotify.com/track/1', title: 'Song', top: 200, col: 0 },
    { id: 'right', kind: 'note', text: 'right', top: 0, col: 1 },
    { id: 'left', kind: 'photo', jpeg: 'abc', width: 3, height: 2, top: 0, col: 0 },
    { id: 'stamp', kind: 'stamp', jpeg: 'abc', x: 0, y: 0 } as DayContent['widgets'][number],
    { id: 'empty', kind: 'note', text: '  ', top: 400, col: 0 },
  ],
};

test("a day's board becomes posts in the order it read, the first newest", () => {
  const posts = postsFromDay(board, at('2026-10-20', 9));
  assert.deepEqual(
    posts.map((p) => p.key),
    ['left', 'right', 'song'],
  );
  assert.ok(posts[0].createdAt > posts[1].createdAt && posts[1].createdAt > posts[2].createdAt);
  assert.deepEqual(posts[0].content, { kind: 'photo', photos: [{ jpeg: 'abc', width: 3, height: 2 }] });
  assert.deepEqual(posts[2].content, { kind: 'song', song: { url: 'https://open.spotify.com/track/1', title: 'Song' } });
});

test('converted posts stay on their day', () => {
  // Made that morning: timed from then.
  assert.equal(postsFromDay(board, at('2026-10-20', 9)).at(-1)!.createdAt, at('2026-10-20', 9));
  // Made on another day (say, edited later): timed from noon on the day.
  const later = postsFromDay(board, at('2026-10-25', 9));
  assert.ok(later.every((p) => dayKey(p.createdAt) === '2026-10-20'));
  // Made just before midnight: noon too, rather than spilling into the next day.
  assert.ok(postsFromDay(board, at('2026-10-20', 24) - 1).every((p) => dayKey(p.createdAt) === '2026-10-20'));
});

test('stamps, captions and empty notes are dropped', () => {
  const kinds = postsFromDay(board, at('2026-10-20', 9)).map((p) => p.key);
  assert.ok(!kinds.includes('stamp') && !kinds.includes('empty'));
});

test('widgets from before positions keep their order', () => {
  const posts = postsFromDay({ day: '2026-10-20', widgets: [{ id: 'a', kind: 'note', text: 'a' }, { id: 'b', kind: 'note', text: 'b' }] }, at('2026-10-20', 9));
  assert.deepEqual(
    posts.map((p) => p.key),
    ['a', 'b'],
  );
});

test('a title-and-body entry becomes one note', () => {
  assert.deepEqual(postsFromOld({ title: 'Hi', body: 'there' }, 5), [{ key: 'note', createdAt: 5, content: { kind: 'note', text: 'Hi\n\nthere' } }]);
  assert.deepEqual(postsFromOld({ title: '', body: '' }, 5), []);
});

test('posts group by day, newest first', () => {
  const post = (id: string, createdAt: number): Post => ({ id, kind: 'note', text: id, createdAt, updatedAt: createdAt });
  const days = byDay([post('c', at('2026-10-21', 8)), post('b', at('2026-10-20', 20)), post('a', at('2026-10-20', 9))]);
  assert.deepEqual(
    days.map((d) => [d.day, d.posts.map((p) => p.id)]),
    [
      ['2026-10-21', ['c']],
      ['2026-10-20', ['b', 'a']],
    ],
  );
});
