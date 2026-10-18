import assert from 'node:assert/strict';
import { test } from 'node:test';

import { findSpotifyLink, readMeta } from './spotify';

test('finds a link inside shared text', () => {
  assert.equal(
    findSpotifyLink('Check this out https://open.spotify.com/track/abc?si=1 so good'),
    'https://open.spotify.com/track/abc?si=1',
  );
  assert.equal(findSpotifyLink('no link here'), null);
});

test('reads and decodes meta tags', () => {
  const html = '<meta property="og:title" content="Don&#39;t Stop &amp; Go"/><meta name="music:musician_description" content="A"/>';
  assert.equal(readMeta(html, 'og:title'), "Don't Stop & Go");
  assert.equal(readMeta(html, 'music:musician_description'), 'A');
});
