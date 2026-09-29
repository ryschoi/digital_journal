import * as SecureStore from 'expo-secure-store';

import { base64ToBytes, bytesToBase64 } from './encoding';

// On iOS/Android the master key lives in the Keychain / Keystore, so the app
// stays unlocked (and usable offline) across restarts.
const KEY = 'journal.masterKey';

export async function saveMasterKey(key: Uint8Array): Promise<void> {
  await SecureStore.setItemAsync(KEY, bytesToBase64(key));
}

export async function loadMasterKey(): Promise<Uint8Array | null> {
  const value = await SecureStore.getItemAsync(KEY);
  return value ? base64ToBytes(value) : null;
}

export async function clearMasterKey(): Promise<void> {
  await SecureStore.deleteItemAsync(KEY);
}
