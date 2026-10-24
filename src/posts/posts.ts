import { hmac } from '@noble/hashes/hmac.js';
import { sha256 } from '@noble/hashes/sha2.js';
import { bytesToHex } from '@noble/hashes/utils.js';
import { randomUUID } from 'expo-crypto';

import { requireActiveKey } from '../crypto/activeKey';
import { openJSON, sealJSON } from '../crypto/cipher';
import { utf8Encode } from '../crypto/encoding';
import { randomBytes } from '../crypto/random';
import { localStore } from '../db/localStore';
import { syncEngine } from '../sync/syncEngine';
import { withPositions } from '../widgets/layout';
import type { Widget } from '../widgets/types';

/**
 * One entry per day. Everything inside it is encrypted as one JSON blob, so
 * new widget kinds can be added here without any server changes.
 */
export type EntryContent = {
  /** Local calendar day, YYYY-MM-DD. */
  day: string;
  /** In grid order. */
  widgets: Widget[];
};

/** Entries written before the widget grid. Read-only: they're converted to a note on the day's grid. */
type LegacyContent = { title: string; body: string };

export type Entry = EntryContent & {
  id: string;
  createdAt: number;
  updatedAt: number;
};

/** YYYY-MM-DD in the device's time zone. */
export function dayKey(date: Date = new Date()): string {
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
}

export function parseDayKey(day: string): Date {
  const [y, m, d] = day.split('-').map(Number);
  return new Date(y, m - 1, d);
}

/**
 * The same day gets the same entry id on every device, so two devices editing
 * one day merge into one entry (last write wins) instead of making duplicates.
 * It's keyed with the master key so the server can't tell which day an id is.
 */
export function dayEntryId(day: string): string {
  const h = bytesToHex(hmac(sha256, requireActiveKey(), utf8Encode(`day:${day}`))).slice(0, 32);
  // Shaped as a v4 UUID because the server column is `uuid`.
  const variant = ((parseInt(h[16], 16) & 0x3) | 0x8).toString(16);
  return `${h.slice(0, 8)}-${h.slice(8, 12)}-4${h.slice(13, 16)}-${variant}${h.slice(17, 20)}-${h.slice(20, 32)}`;
}

export const newWidgetId = () => randomUUID();

// The entry id is used as associated data, so ciphertext can't be moved to another entry.
const encrypt = (id: string, content: EntryContent) =>
  sealJSON(requireActiveKey(), content, randomBytes(24), `entry:${id}`);

function decrypt(id: string, ciphertext: string, createdAt: number): EntryContent {
  const c = openJSON<EntryContent | LegacyContent>(requireActiveKey(), ciphertext, `entry:${id}`);
  if ('widgets' in c) return c;
  const text = [c.title, c.body].filter(Boolean).join('\n\n');
  return {
    day: dayKey(new Date(createdAt)),
    widgets: text ? [{ id: `legacy-${id}`, kind: 'note', size: 'medium', text }] : [],
  };
}

function afterWrite() {
  syncEngine.notifyLocalChange();
  syncEngine.requestSync();
}

export async function listEntries(): Promise<Entry[]> {
  const rows = await localStore.listActive();
  const entries: Entry[] = [];
  for (const row of rows) {
    try {
      entries.push({ id: row.id, createdAt: row.createdAt, updatedAt: row.updatedAt, ...decrypt(row.id, row.ciphertext, row.createdAt) });
    } catch {
      console.warn(`Could not decrypt entry ${row.id}`);
    }
  }
  return entries;
}

/** Days with at least one widget, newest first. Older entries on the same day are combined. */
export async function listDays(): Promise<EntryContent[]> {
  const byDay = new Map<string, Widget[]>();
  const entries = (await listEntries()).sort((a, b) => a.createdAt - b.createdAt);
  for (const e of entries) byDay.set(e.day, [...(byDay.get(e.day) ?? []), ...e.widgets]);
  return [...byDay]
    .filter(([, widgets]) => widgets.length > 0)
    .map(([day, widgets]) => ({ day, widgets }))
    .sort((a, b) => b.day.localeCompare(a.day));
}

/** The day's widgets, including any notes converted from older entries on that day. */
export async function getDay(day: string): Promise<Widget[]> {
  return withPositions((await listDays()).find((d) => d.day === day)?.widgets ?? []);
}

export async function saveDay(day: string, widgets: Widget[]): Promise<void> {
  const id = dayEntryId(day);
  const now = Date.now();
  const existing = await localStore.get(id);
  // Keep the clock moving forward even if this device's clock is behind.
  const updatedAt = existing ? Math.max(now, existing.updatedAt + 1) : now;
  await localStore.upsert({
    id,
    ciphertext: encrypt(id, { day, widgets }),
    createdAt: existing?.createdAt ?? now,
    updatedAt,
    deleted: false,
    dirty: true,
  });
  // The day's entry now holds everything, so retire older entries for this day.
  for (const e of await listEntries()) {
    if (e.id !== id && e.day === day) await deleteEntry(e.id, false);
  }
  afterWrite();
}

/** Soft delete: a tombstone syncs to other devices. Its content is wiped. */
export async function deleteEntry(id: string, notify = true): Promise<void> {
  const existing = await localStore.get(id);
  if (!existing) return;
  const updatedAt = Math.max(Date.now(), existing.updatedAt + 1);
  await localStore.upsert({ ...existing, ciphertext: encrypt(id, { day: '', widgets: [] }), deleted: true, updatedAt, dirty: true });
  if (notify) afterWrite();
}
