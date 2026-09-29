// The unlocked master key for the current session, held in memory only.
// AuthProvider sets it on sign-in/unlock and clears it on sign-out.
let activeKey: Uint8Array | null = null;

export function setActiveKey(key: Uint8Array | null) {
  activeKey = key;
}

export function requireActiveKey(): Uint8Array {
  if (!activeKey) throw new Error('Journal is locked');
  return activeKey;
}
