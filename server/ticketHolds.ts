/**
 * Seat holds confirmed by the venue (Φ29) — the real «partner» that needs no
 * signed partnership: the host sends the venue a link; the box office opens
 * it (no account), sees the request and confirms or declines, optionally with
 * a note for the group (e.g. «on Alex's name, code 4821»).
 *
 * Two secrets, both stored as SHA-256 only:
 * - the host key (made on the host's phone) reads the status and cancels;
 * - the venue key (made here) is in the venue link's #fragment and decides.
 */
import fs from 'node:fs';
import path from 'node:path';
import { createHash, randomBytes, timingSafeEqual } from 'node:crypto';
import { DatabaseSync } from 'node:sqlite';
import { runtimeDir } from './runtimeDir.ts';
import { stripControl } from '../src/lib/inviteCard.ts';

export const HOLD_ID_PATTERN = /^hold_[a-f0-9]{24}$/;
const KEY_PATTERN = /^[A-Za-z0-9_-]{16,128}$/;

export interface HoldCard {
  eventTitle: string;
  date: string;
  time: string;
  area: string;
  seats: number;
  unitPrice: number;
  hostFirstName: string;
}

export type HoldStatus = 'pending' | 'confirmed' | 'declined' | 'cancelled';

export interface HoldView {
  id: string;
  card: HoldCard;
  status: HoldStatus;
  note: string;
  decidedAt: string | null;
}

const str = (v: unknown, max: number) => (typeof v === 'string' ? stripControl(v).trim().slice(0, max) : '');

export function sanitizeHoldCard(raw: unknown): HoldCard | null {
  if (!raw || typeof raw !== 'object') return null;
  const r = raw as Record<string, unknown>;
  const seats = Number(r.seats);
  const unitPrice = Number(r.unitPrice);
  const card: HoldCard = {
    eventTitle: str(r.eventTitle, 140),
    date: str(r.date, 10),
    time: str(r.time, 5),
    area: str(r.area, 80),
    seats: Number.isInteger(seats) ? seats : -1,
    unitPrice: Number.isFinite(unitPrice) ? Math.round(unitPrice * 100) / 100 : -1,
    hostFirstName: str(r.hostFirstName, 40),
  };
  if (!card.eventTitle || !/^\d{4}-\d{2}-\d{2}$/.test(card.date) || !/^\d{1,2}:\d{2}$/.test(card.time)) return null;
  if (card.seats < 1 || card.seats > 50 || card.unitPrice < 0 || card.unitPrice > 10_000) return null;
  return card;
}

export const validKey = (k: unknown): k is string => typeof k === 'string' && KEY_PATTERN.test(k);
const hash = (k: string) => createHash('sha256').update(k).digest('hex');
function matches(stored: string, key: string) {
  const a = Buffer.from(stored);
  const b = Buffer.from(hash(key));
  return a.length === b.length && timingSafeEqual(a, b);
}

export function openTicketHoldsDb(file = path.join(runtimeDir(), 'ticket-holds.db')): DatabaseSync {
  if (file !== ':memory:') fs.mkdirSync(path.dirname(file), { recursive: true });
  const db = new DatabaseSync(file);
  db.exec(`
    CREATE TABLE IF NOT EXISTS ticket_holds (
      id TEXT PRIMARY KEY NOT NULL,
      card TEXT NOT NULL,
      host_key_hash TEXT NOT NULL,
      venue_key_hash TEXT NOT NULL,
      status TEXT NOT NULL DEFAULT 'pending',
      note TEXT NOT NULL DEFAULT '',
      decided_at TEXT,
      created_at TEXT NOT NULL,
      group_id TEXT,
      host_id TEXT,
      members TEXT NOT NULL DEFAULT '[]',
      payments TEXT NOT NULL DEFAULT '{}'
    );
  `);
  const cols = (db.prepare('PRAGMA table_info(ticket_holds)').all() as { name: string }[]).map((c) => c.name);
  if (!cols.includes('group_id')) db.exec('ALTER TABLE ticket_holds ADD COLUMN group_id TEXT');
  if (!cols.includes('host_id')) db.exec('ALTER TABLE ticket_holds ADD COLUMN host_id TEXT');
  if (!cols.includes('members')) db.exec("ALTER TABLE ticket_holds ADD COLUMN members TEXT NOT NULL DEFAULT '[]'");
  if (!cols.includes('payments')) db.exec("ALTER TABLE ticket_holds ADD COLUMN payments TEXT NOT NULL DEFAULT '{}'");
  return db;
}

type Row = {
  id: string;
  card: string;
  host_key_hash: string;
  venue_key_hash: string;
  status: HoldStatus;
  note: string;
  decided_at: string | null;
  group_id?: string | null;
  host_id?: string | null;
  members?: string;
  payments?: string;
};

const parseMembers = (raw: string | undefined) => {
  try {
    const v = JSON.parse(raw || '[]') as unknown;
    return Array.isArray(v) ? v.filter((id): id is string => typeof id === 'string') : [];
  } catch {
    return [] as string[];
  }
};
const parsePayments = (raw: string | undefined) => {
  try {
    const v = JSON.parse(raw || '{}') as unknown;
    return v && typeof v === 'object' && !Array.isArray(v) ? (v as Record<string, 'pending' | 'paid'>) : {};
  } catch {
    return {} as Record<string, 'pending' | 'paid'>;
  }
};

const view = (r: Row): HoldView => ({ id: r.id, card: JSON.parse(r.card) as HoldCard, status: r.status, note: r.note, decidedAt: r.decided_at });
const row = (db: DatabaseSync, id: string) => db.prepare('SELECT * FROM ticket_holds WHERE id = ?').get(id) as Row | undefined;

export const GROUP_ID_PATTERN = /^[A-Za-z0-9_-]{1,64}$/;
export const USER_ID_PATTERN = /^[A-Za-z0-9_-]{1,64}$/;

export function sanitizeHoldMembers(raw: unknown): string[] | null {
  if (!Array.isArray(raw) || raw.length < 1 || raw.length > 50) return null;
  const members: string[] = [];
  for (const id of raw) {
    if (typeof id !== 'string' || !USER_ID_PATTERN.test(id)) return null;
    if (!members.includes(id)) members.push(id);
  }
  return members;
}

/** What a group member may see — never host or venue secrets. */
export interface MemberHoldView {
  id: string;
  groupId: string;
  status: HoldStatus;
  note: string;
  decidedAt: string | null;
  payments: Record<string, 'pending' | 'paid'>;
  unitPrice: number;
  seats: number;
}

const memberView = (r: Row): MemberHoldView | null => {
  if (!r.group_id) return null;
  const card = JSON.parse(r.card) as HoldCard;
  const members = parseMembers(r.members);
  const stored = parsePayments(r.payments);
  const payments = Object.fromEntries(members.map((id) => [id, stored[id] === 'paid' ? 'paid' : 'pending'])) as Record<
    string,
    'pending' | 'paid'
  >;
  return {
    id: r.id,
    groupId: r.group_id,
    status: r.status,
    note: r.note,
    decidedAt: r.decided_at,
    payments,
    unitPrice: card.unitPrice,
    seats: card.seats,
  };
};

const latestForGroup = (db: DatabaseSync, groupId: string) =>
  db.prepare('SELECT * FROM ticket_holds WHERE group_id = ? ORDER BY created_at DESC, rowid DESC LIMIT 1').get(groupId) as Row | undefined;

export function createHold(
  db: DatabaseSync,
  card: HoldCard,
  hostKey: string,
  now = new Date(),
  group?: { groupId: string; members: string[]; hostId?: string },
): { id: string; venueKey: string } {
  const id = `hold_${randomBytes(12).toString('hex')}`;
  const venueKey = randomBytes(24).toString('base64url');
  const members = group?.members ?? [];
  const payments = Object.fromEntries(members.map((uid) => [uid, 'pending']));
  db.prepare(
    'INSERT INTO ticket_holds (id, card, host_key_hash, venue_key_hash, created_at, group_id, host_id, members, payments) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)',
  ).run(
    id,
    JSON.stringify(card),
    hash(hostKey),
    hash(venueKey),
    now.toISOString(),
    group?.groupId ?? null,
    group?.hostId ?? null,
    JSON.stringify(members),
    JSON.stringify(payments),
  );
  return { id, venueKey };
}

/** The request as the venue sees it, or as the host sees it — each with their own key. */
export function readHold(db: DatabaseSync, id: string, key: { venue?: string; host?: string }): HoldView | 'not_found' | 'forbidden' {
  const r = row(db, id);
  if (!r) return 'not_found';
  const ok = (key.venue && matches(r.venue_key_hash, key.venue)) || (key.host && matches(r.host_key_hash, key.host));
  return ok ? view(r) : 'forbidden';
}

export function decideHold(
  db: DatabaseSync,
  id: string,
  venueKey: string,
  decision: 'confirmed' | 'declined',
  note: unknown,
  now = new Date(),
): HoldView | 'not_found' | 'forbidden' | 'already_decided' {
  const r = row(db, id);
  if (!r) return 'not_found';
  if (!matches(r.venue_key_hash, venueKey)) return 'forbidden';
  if (r.status !== 'pending') return 'already_decided';
  db.prepare('UPDATE ticket_holds SET status = ?, note = ?, decided_at = ? WHERE id = ?').run(decision, str(note, 200), now.toISOString(), id);
  return view(row(db, id)!);
}

export function cancelHold(db: DatabaseSync, id: string, hostKey: string): 'ok' | 'not_found' | 'forbidden' {
  const r = row(db, id);
  if (!r) return 'not_found';
  if (!matches(r.host_key_hash, hostKey)) return 'forbidden';
  db.prepare("UPDATE ticket_holds SET status = 'cancelled' WHERE id = ?").run(id);
  return 'ok';
}

export function hasActiveGroupHold(db: DatabaseSync, groupId: string): boolean {
  const r = latestForGroup(db, groupId);
  return Boolean(r && r.status !== 'cancelled' && r.status !== 'declined');
}

export function readHoldForMember(
  db: DatabaseSync,
  groupId: string,
  identities: readonly string[],
  liveMember: (userId: string) => boolean,
): MemberHoldView | 'not_found' | 'forbidden' {
  const r = latestForGroup(db, groupId);
  if (!r) return 'not_found';
  const who = identities.find((id) => liveMember(id));
  if (!who) return 'forbidden';
  return memberView(r) ?? 'not_found';
}

export function markMemberPaid(
  db: DatabaseSync,
  groupId: string,
  identities: readonly string[],
  holdId: string,
  liveMember: (userId: string) => boolean,
): MemberHoldView | 'not_found' | 'forbidden' | 'not_confirmed' | 'mismatch' {
  const r = latestForGroup(db, groupId);
  if (!r) return 'not_found';
  if (r.id !== holdId) return 'mismatch';
  const who = identities.find((id) => liveMember(id) && parseMembers(r.members).includes(id));
  if (!who) return 'forbidden';
  if (r.status !== 'confirmed') return 'not_confirmed';
  const payments = parsePayments(r.payments);
  payments[who] = 'paid';
  db.prepare('UPDATE ticket_holds SET payments = ? WHERE id = ?').run(JSON.stringify(payments), r.id);
  return memberView(row(db, r.id)!) ?? 'not_found';
}

export function cancelHoldForGroup(
  db: DatabaseSync,
  groupId: string,
  identities: readonly string[],
  holdId: string,
): 'ok' | 'not_found' | 'forbidden' | 'mismatch' {
  const r = latestForGroup(db, groupId);
  if (!r) return 'not_found';
  if (r.id !== holdId) return 'mismatch';
  if (!r.host_id || !identities.includes(r.host_id)) return 'forbidden';
  db.prepare("UPDATE ticket_holds SET status = 'cancelled' WHERE id = ?").run(r.id);
  return 'ok';
}

/** Host-key migration: attach an unlinked (pre-group) hold to the trusted live group. */
export function linkHoldToGroup(
  db: DatabaseSync,
  id: string,
  hostKey: string,
  groupId: string,
  members: string[],
  hostId: string,
): MemberHoldView | 'not_found' | 'forbidden' | 'conflict' {
  const r = row(db, id);
  if (!r) return 'not_found';
  if (!matches(r.host_key_hash, hostKey)) return 'forbidden';
  if (r.group_id && r.group_id !== groupId) return 'conflict';
  const stored = parsePayments(r.payments);
  const payments = Object.fromEntries(members.map((uid) => [uid, stored[uid] === 'paid' ? 'paid' : 'pending']));
  db.prepare('UPDATE ticket_holds SET group_id = ?, host_id = ?, members = ?, payments = ? WHERE id = ?').run(
    groupId,
    hostId,
    JSON.stringify(members),
    JSON.stringify(payments),
    id,
  );
  return memberView(row(db, id)!) ?? 'not_found';
}

/** Legacy: a confirmed hold with no group_id can be marked paid with the host key. */
export function markPaidByHostKey(
  db: DatabaseSync,
  id: string,
  hostKey: string,
  userId: string,
): MemberHoldView | HoldView | 'not_found' | 'forbidden' | 'not_confirmed' | 'use_group' {
  const r = row(db, id);
  if (!r) return 'not_found';
  if (!matches(r.host_key_hash, hostKey)) return 'forbidden';
  if (r.group_id) return 'use_group';
  if (r.status !== 'confirmed') return 'not_confirmed';
  const payments = parsePayments(r.payments);
  payments[userId] = 'paid';
  db.prepare('UPDATE ticket_holds SET payments = ? WHERE id = ?').run(JSON.stringify(payments), id);
  const linked = memberView(row(db, id)!);
  return linked ?? view(row(db, id)!);
}
