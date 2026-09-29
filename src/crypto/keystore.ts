import { base64ToBytes, bytesToBase64 } from './encoding';

// Web: browsers have no secure keychain. The master key is kept in
// sessionStorage, so it survives reloads but is dropped when the tab closes.
// The user then re-enters their password on the unlock screen. Encrypted
// entries stay in IndexedDB either way.
const KEY = 'journal.masterKey';

export async function saveMasterKey(key: Uint8Array): Promise<void> {
  sessionStorage.setItem(KEY, bytesToBase64(key));
}

export async function loadMasterKey(): Promise<Uint8Array | null> {
  const value = sessionStorage.getItem(KEY);
  return value ? base64ToBytes(value) : null;
}

export async function clearMasterKey(): Promise<void> {
  sessionStorage.removeItem(KEY);
}
