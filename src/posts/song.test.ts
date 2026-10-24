import assert from 'node:assert/strict';
import { test } from 'node:test';

import { findSongLink, parseAppleMusicLink, readMeta } from './song';

test('finds a link inside shared text', () => {
  assert.equal(
    findSongLink('Check this out https://open.spotify.com/track/abc?si=1 so good'),
    'https://open.spotify.com/track/abc?si=1',
  );
  assert.equal(
    findSongLink('Listen https://music.apple.com/us/album/blinding-lights/1499378108?i=1499378615'),
    'https://music.apple.com/us/album/blinding-lights/1499378108?i=1499378615',
  );
  assert.equal(findSongLink('no link here'), null);
});

test('reads the song id from Apple Music links', () => {
  assert.deepEqual(parseAppleMusicLink('https://music.apple.com/us/album/blinding-lights/1499378108?i=1499378615'), { country: 'us', id: '1499378615' });
  assert.deepEqual(parseAppleMusicLink('https://music.apple.com/gb/song/blinding-lights/1499378615'), { country: 'gb', id: '1499378615' });
  assert.deepEqual(parseAppleMusicLink('https://music.apple.com/us/album/after-hours/1499378108'), { country: 'us', id: '1499378108' });
  assert.equal(parseAppleMusicLink('https://music.apple.com/us/playlist/todays-hits/pl.f4d106fed2bd41149aaacabb233eb5eb'), null);
});

test('reads and decodes meta tags', () => {
  const html = '<meta property="og:title" content="Don&#39;t Stop &amp; Go"/><meta name="music:musician_description" content="A"/>';
  assert.equal(readMeta(html, 'og:title'), "Don't Stop & Go");
  assert.equal(readMeta(html, 'music:musician_description'), 'A');
});
