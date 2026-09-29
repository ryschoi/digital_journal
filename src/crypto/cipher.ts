import { xchacha20poly1305 } from '@noble/ciphers/chacha.js';

import { base64ToBytes, bytesToBase64, concat, utf8Decode, utf8Encode } from './encoding';

// Sealed format: "v1." + base64(nonce[24] || ciphertext+tag)
const VERSION = 'v1';
const NONCE_LENGTH = 24;

/**
 * Encrypt bytes with XChaCha20-Poly1305. `aad` binds the ciphertext to its
 * context (e.g. the entry id) so it can't be swapped onto another record.
 * The nonce is passed in so callers control the randomness source.
 */
export function seal(key: Uint8Array, plaintext: Uint8Array, nonce: Uint8Array, aad?: string): string {
  if (nonce.length !== NONCE_LENGTH) throw new Error('Nonce must be 24 bytes');
  const cipher = xchacha20poly1305(key, nonce, aad ? utf8Encode(aad) : undefined);
  return `${VERSION}.${bytesToBase64(concat(nonce, cipher.encrypt(plaintext)))}`;
}

export function open(key: Uint8Array, sealed: string, aad?: string): Uint8Array {
  const [version, payload] = sealed.split('.');
  if (version !== VERSION || !payload) throw new Error('Unsupported ciphertext format');
  const bytes = base64ToBytes(payload);
  const nonce = bytes.subarray(0, NONCE_LENGTH);
  const cipher = xchacha20poly1305(key, nonce, aad ? utf8Encode(aad) : undefined);
  return cipher.decrypt(bytes.subarray(NONCE_LENGTH));
}

export function sealJSON(key: Uint8Array, value: unknown, nonce: Uint8Array, aad?: string): string {
  return seal(key, utf8Encode(JSON.stringify(value)), nonce, aad);
}

export function openJSON<T>(key: Uint8Array, sealed: string, aad?: string): T {
  return JSON.parse(utf8Decode(open(key, sealed, aad))) as T;
}
