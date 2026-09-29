/** An entry as stored on the device. Content is always ciphertext at rest. */
export type LocalEntry = {
  id: string;
  ciphertext: string;
  createdAt: number; // epoch ms
  updatedAt: number; // epoch ms, the last-write-wins clock
  deleted: boolean;
  /** true = changed locally and not yet pushed to the server */
  dirty: boolean;
};

export interface LocalStore {
  upsert(entry: LocalEntry): Promise<void>;
  get(id: string): Promise<LocalEntry | null>;
  listActive(): Promise<LocalEntry[]>;
  listDirty(): Promise<LocalEntry[]>;
  /** Clear `dirty` only if the row hasn't been edited again since it was pushed. */
  markClean(id: string, pushedUpdatedAt: number): Promise<void>;
  getMeta(key: string): Promise<string | null>;
  setMeta(key: string, value: string): Promise<void>;
  /** Wipe everything (used on sign-out). */
  clear(): Promise<void>;
}
