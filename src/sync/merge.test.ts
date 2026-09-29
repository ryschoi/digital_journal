/// <reference types="node" />
import assert from 'node:assert/strict';
import { test } from 'node:test';

import type { LocalEntry } from '../db/types';
import { fromRemote, shouldApplyRemote, toRemote } from './merge';

const entry = (updatedAt: number, dirty = false): LocalEntry => ({
  id: '00000000-0000-0000-0000-000000000001',
  ciphertext: 'v1.x',
  createdAt: 1_000,
  updatedAt,
  deleted: false,
  dirty,
});

test('last write wins', () => {
  assert.ok(shouldApplyRemote(null, entry(5)), 'new remote entry is applied');
  assert.ok(shouldApplyRemote(entry(5, true), entry(6)), 'newer remote beats a pending local edit');
  assert.ok(!shouldApplyRemote(entry(7, true), entry(6)), 'older remote never overwrites a newer local edit');
  assert.ok(!shouldApplyRemote(entry(6, true), entry(6)), 'same version does not clobber a pending local edit');
  assert.ok(shouldApplyRemote(entry(6), entry(6)), 'same version refreshes a clean row');
});

test('remote row conversion round-trips', () => {
  const e = entry(1_727_564_487_164);
  const remote = { ...toRemote(e), server_updated_at: new Date().toISOString() };
  // Postgres returns "+00:00" offsets rather than "Z"
  remote.updated_at = remote.updated_at.replace('Z', '+00:00');
  assert.deepEqual(fromRemote(remote), e);
});
