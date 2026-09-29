/// <reference types="node" />
import assert from 'node:assert/strict';
import { randomBytes } from 'node:crypto';
import { test } from 'node:test';

import { openJSON, sealJSON } from './cipher';
import {
  createKeyBundle,
  deriveCredentials,
  isValidRecoveryPhrase,
  recoveryPhraseFromEntropy,
  rewrapForPassword,
  unwrapWithPassword,
  unwrapWithRecoveryPhrase,
} from './keys';

const rand = (n: number) => new Uint8Array(randomBytes(n));

test('entry encryption round-trips and is bound to its id', () => {
  const key = rand(32);
  const sealed = sealJSON(key, { title: 'Hi', body: 'Secret' }, rand(24), 'entry:a');
  assert.match(sealed, /^v1\./);
  assert.deepEqual(openJSON(key, sealed, 'entry:a'), { title: 'Hi', body: 'Secret' });
  assert.throws(() => openJSON(key, sealed, 'entry:b'), 'ciphertext moved to another entry must fail');
  assert.throws(() => openJSON(rand(32), sealed, 'entry:a'), 'wrong key must fail');
});

test('derivation is deterministic, case-insensitive on email, and separates auth from KEK', async () => {
  const a = await deriveCredentials('Me@Example.com ', 'correct horse battery');
  const b = await deriveCredentials('me@example.com', 'correct horse battery');
  const c = await deriveCredentials('me@example.com', 'wrong password');
  assert.equal(a.authPassword, b.authPassword);
  assert.deepEqual(a.kek, b.kek);
  assert.notEqual(a.authPassword, c.authPassword);
  assert.equal(a.authPassword.length, 64);
  assert.notEqual(a.authPassword, Buffer.from(a.kek).toString('hex'));
});

test('master key unwraps with the password or the recovery phrase', async () => {
  const masterKey = rand(32);
  const entropy = rand(32);
  const { kek } = await deriveCredentials('me@example.com', 'correct horse battery');
  const bundle = createKeyBundle({ masterKey, kek, recoveryEntropy: entropy, nonces: [rand(24), rand(24)] });

  assert.deepEqual(unwrapWithPassword(bundle, kek), masterKey);
  assert.throws(() => unwrapWithPassword(bundle, rand(32)));

  const phrase = recoveryPhraseFromEntropy(entropy);
  assert.equal(phrase.split(' ').length, 24);
  assert.ok(isValidRecoveryPhrase(`  ${phrase.toUpperCase()}  `));
  assert.deepEqual(unwrapWithRecoveryPhrase(bundle, phrase), masterKey);

  const { kek: newKek } = await deriveCredentials('me@example.com', 'new password here');
  const rewrapped = rewrapForPassword(bundle, masterKey, newKek, rand(24));
  assert.deepEqual(unwrapWithPassword(rewrapped, newKek), masterKey);
  assert.throws(() => unwrapWithPassword(rewrapped, kek));
});
