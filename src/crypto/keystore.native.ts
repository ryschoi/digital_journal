import * as SecureStore from 'expo-secure-store';

import { base64ToBytes, bytesToBase64 } from './encoding';

// On iOS/Android the master key lives in the Keychain / Keystore, so the app
// stays unlocked (and usable offline) across restarts.
const KEY = 'journal.masterKey';

// Readable any time after the phone has been unlocked once since it started, not only while it's unlocked right now.
// The default (only while unlocked) can fail to read the key when the app wakes in the background or just after a
// restart, which in local-only mode used to look like "no key". Saving again moves an existing key to this setting.
const OPTIONS = { keychainAccessible: SecureStore.AFTER_FIRST_UNLOCK };

export async function saveMasterKey(key: Uint8Array): Promise<void> {
  await SecureStore.setItemAsync(KEY, bytesToBase64(key), OPTIONS);
}

export async function loadMasterKey(): Promise<Uint8Array | null> {
  const value = await SecureStore.getItemAsync(KEY);
  return value ? base64ToBytes(value) : null;
}

export async function clearMasterKey(): Promise<void> {
  await SecureStore.deleteItemAsync(KEY);
}
