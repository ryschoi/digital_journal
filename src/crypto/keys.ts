/**
 * Key hierarchy
 * -------------
 * password ──argon2id(salt = hash(email))──► root
 *   root ──HKDF "kek"──►  key-encryption key (never leaves the device)
 *   root ──HKDF "auth"──► auth password sent to Supabase instead of the real password
 *
 * master key (random, 32 bytes) encrypts every entry. It's stored on the server
 * only in wrapped (encrypted) form, twice:
 *   - wrapped by the password KEK  → normal sign-in on any device
 *   - wrapped by the recovery key  → recovery if the password is forgotten
 *
 * Because Supabase only ever sees the derived auth password, the server can't
 * derive the KEK and can't decrypt anything.
 *
 * This module is pure (no platform imports) so it can be unit tested in Node.
 * Callers supply random bytes.
 */
import { argon2idAsync } from '@noble/hashes/argon2.js';
import { hkdf } from '@noble/hashes/hkdf.js';
import { sha256 } from '@noble/hashes/sha2.js';
import { bytesToHex } from '@noble/hashes/utils.js';
import { entropyToMnemonic, mnemonicToEntropy, validateMnemonic } from '@scure/bip39';
import { wordlist } from '@scure/bip39/wordlists/english.js';

import { open, seal } from './cipher';
import { utf8Encode } from './encoding';

// OWASP minimum for argon2id. Runs in pure JS, so it takes a few seconds on older phones.
// Changing these changes every user's auth password, so a change needs a migration.
export const KDF_PARAMS = { alg: 'argon2id', t: 2, m: 19456, p: 1 } as const;

const MASTER_KEY_AAD = 'journal/master-key';

export type KeyBundle = {
  v: 1;
  kdf: typeof KDF_PARAMS;
  wrappedByPassword: string;
  wrappedByRecovery: string;
};

export type Credentials = {
  /** Sent to Supabase as the account password. */
  authPassword: string;
  /** Key-encryption key; only ever held in memory. */
  kek: Uint8Array;
};

export function normalizeEmail(email: string): string {
  return email.trim().toLowerCase();
}

export async function deriveCredentials(email: string, password: string): Promise<Credentials> {
  const salt = sha256(utf8Encode(`digital-journal/v1/${normalizeEmail(email)}`)).subarray(0, 16);
  const root = await argon2idAsync(password, salt, {
    t: KDF_PARAMS.t,
    m: KDF_PARAMS.m,
    p: KDF_PARAMS.p,
    dkLen: 32,
  });
  return {
    kek: hkdf(sha256, root, undefined, utf8Encode('journal/kek'), 32),
    authPassword: bytesToHex(hkdf(sha256, root, undefined, utf8Encode('journal/auth'), 32)),
  };
}

function recoveryKeyFromEntropy(entropy: Uint8Array): Uint8Array {
  return hkdf(sha256, entropy, undefined, utf8Encode('journal/recovery'), 32);
}

/** Turn 32 random bytes into a 24-word recovery phrase. */
export function recoveryPhraseFromEntropy(entropy: Uint8Array): string {
  return entropyToMnemonic(entropy, wordlist);
}

export function isValidRecoveryPhrase(phrase: string): boolean {
  return validateMnemonic(normalizePhrase(phrase), wordlist);
}

function normalizePhrase(phrase: string): string {
  return phrase.trim().toLowerCase().split(/\s+/).join(' ');
}

export function createKeyBundle(params: {
  masterKey: Uint8Array;
  kek: Uint8Array;
  recoveryEntropy: Uint8Array;
  nonces: [Uint8Array, Uint8Array];
}): KeyBundle {
  const recoveryKey = recoveryKeyFromEntropy(params.recoveryEntropy);
  return {
    v: 1,
    kdf: KDF_PARAMS,
    wrappedByPassword: seal(params.kek, params.masterKey, params.nonces[0], MASTER_KEY_AAD),
    wrappedByRecovery: seal(recoveryKey, params.masterKey, params.nonces[1], MASTER_KEY_AAD),
  };
}

/** Throws if the password is wrong (authentication tag mismatch). */
export function unwrapWithPassword(bundle: KeyBundle, kek: Uint8Array): Uint8Array {
  return open(kek, bundle.wrappedByPassword, MASTER_KEY_AAD);
}

export function unwrapWithRecoveryPhrase(bundle: KeyBundle, phrase: string): Uint8Array {
  const entropy = mnemonicToEntropy(normalizePhrase(phrase), wordlist);
  return open(recoveryKeyFromEntropy(entropy), bundle.wrappedByRecovery, MASTER_KEY_AAD);
}

/** Re-wrap the master key under a new password (password change / recovery). */
export function rewrapForPassword(bundle: KeyBundle, masterKey: Uint8Array, newKek: Uint8Array, nonce: Uint8Array): KeyBundle {
  return { ...bundle, wrappedByPassword: seal(newKek, masterKey, nonce, MASTER_KEY_AAD) };
}

export function isKeyBundle(value: unknown): value is KeyBundle {
  const b = value as KeyBundle | undefined;
  return !!b && b.v === 1 && typeof b.wrappedByPassword === 'string' && typeof b.wrappedByRecovery === 'string';
}
