import type { LocalEntry } from '../db/types';

/** Row shape of `public.entries` on Supabase. */
export type RemoteEntry = {
  id: string;
  ciphertext: string;
  deleted: boolean;
  created_at: string;
  updated_at: string;
  server_updated_at: string;
};

export function toRemote(e: LocalEntry): Omit<RemoteEntry, 'server_updated_at'> {
  return {
    id: e.id,
    ciphertext: e.ciphertext,
    deleted: e.deleted,
    created_at: new Date(e.createdAt).toISOString(),
    updated_at: new Date(e.updatedAt).toISOString(),
  };
}

export function fromRemote(r: RemoteEntry): LocalEntry {
  return {
    id: r.id,
    ciphertext: r.ciphertext,
    deleted: r.deleted,
    createdAt: Date.parse(r.created_at),
    updatedAt: Date.parse(r.updated_at),
    dirty: false,
  };
}

/**
 * Last-write-wins by the edit timestamp. A remote version replaces the local one
 * if it's strictly newer, or if it's the same version and we have nothing pending.
 * The server applies the same rule, so all devices end up with the same result.
 */
export function shouldApplyRemote(local: LocalEntry | null, remote: LocalEntry): boolean {
  if (!local) return true;
  if (remote.updatedAt > local.updatedAt) return true;
  return remote.updatedAt === local.updatedAt && !local.dirty;
}
