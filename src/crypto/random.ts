import { getRandomBytes } from 'expo-crypto';

// Always source randomness from the platform CSPRNG via expo-crypto,
// rather than relying on a global `crypto` that Hermes may not provide.
export function randomBytes(length: number): Uint8Array {
  return getRandomBytes(length);
}
