/**
 * The public invite card and the links that carry it (Φ28 → Φ29).
 *
 * One card everywhere: the server stores it (server/invitesStore.ts), and the
 * share link carries it in its #fragment, so the invite opens on any device
 * even where there is no server (static hosting). A #fragment never reaches
 * any server: only the browser that opens the link reads it.
 *
 * Without a server, a guest's answer travels back the same way: a short reply
 * link the guest sends to whoever invited them (in the chat the invite came
 * through). It counts only on the inviting device and only with the invite's
 * reply token, which is in the invite link — so only people who got the link
 * can answer.
 */

export type InviteAnswer = 'going' | 'maybe' | 'no';

export interface InviteCard {
  eventId: string;
  eventTitle: string;
  date: string;
  time: string;
  area: string;
  category: string;
  coverId: string;
  hostFirstName: string;
  members: number;
  targetSize: number;
  closed: boolean;
}

export interface InviteReply {
  name: string;
  status: InviteAnswer;
  at: string;
}

/** Drops control characters (code points below 32, and 127) without a control-char regex. */
export const stripControl = (v: string) =>
  Array.from(v)
    .filter((ch) => {
      const c = ch.codePointAt(0) ?? 0;
      return c >= 32 && c !== 127;
    })
    .join('');
const str = (v: unknown, max: number) => (typeof v === 'string' ? stripControl(v).trim().slice(0, max) : '');
const int = (v: unknown, min: number, max: number) => {
  const n = typeof v === 'number' ? v : Number(v);
  return Number.isFinite(n) ? Math.min(max, Math.max(min, Math.round(n))) : null;
};

/** Accepts only the public fields, bounded; anything else is dropped. */
export function sanitizeCard(raw: unknown): InviteCard | null {
  if (!raw || typeof raw !== 'object') return null;
  const r = raw as Record<string, unknown>;
  const card: InviteCard = {
    eventId: str(r.eventId, 64),
    eventTitle: str(r.eventTitle, 140),
    date: str(r.date, 10),
    time: str(r.time, 5),
    area: str(r.area, 80),
    category: str(r.category, 40),
    coverId: str(r.coverId, 40),
    hostFirstName: str(r.hostFirstName, 40),
    members: int(r.members, 0, 50) ?? -1,
    targetSize: int(r.targetSize, 1, 50) ?? -1,
    closed: r.closed === true,
  };
  if (!card.eventId || !card.eventTitle || !/^\d{4}-\d{2}-\d{2}$/.test(card.date) || !/^\d{1,2}:\d{2}$/.test(card.time)) return null;
  if (card.members < 0 || card.targetSize < 1) return null;
  return card;
}

export function sanitizeReply(raw: unknown): { name: string; status: InviteAnswer } | null {
  if (!raw || typeof raw !== 'object') return null;
  const r = raw as Record<string, unknown>;
  const name = str(r.name, 40).replace(/\s+/g, ' ');
  const status = r.status;
  if (name.length < 2 || (status !== 'going' && status !== 'maybe' && status !== 'no')) return null;
  return { name, status };
}

// ── base64url of UTF-8 JSON (Greek titles and names survive intact) ──────────

function toBase64Url(text: string): string {
  const bytes = new TextEncoder().encode(text);
  let bin = '';
  for (const b of bytes) bin += String.fromCharCode(b);
  return btoa(bin).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

function fromBase64Url(data: string): string | null {
  if (!/^[A-Za-z0-9_-]{1,4000}$/.test(data)) return null;
  try {
    const bin = atob(data.replace(/-/g, '+').replace(/_/g, '/'));
    return new TextDecoder('utf-8', { fatal: true }).decode(Uint8Array.from(bin, (c) => c.charCodeAt(0)));
  } catch {
    return null;
  }
}

const REPLY_TOKEN = /^[a-f0-9]{16,64}$/;

/** 64 random bits: only people who received the invite link can answer by link. */
export function newReplyToken(): string {
  const bytes = new Uint8Array(8);
  crypto.getRandomValues(bytes);
  return Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('');
}

/** `#c=…` for the invite link: the card (short keys) and the reply token. */
export function encodeCardFragment(card: InviteCard, replyToken: string): string {
  const compact = {
    v: 1,
    e: card.eventId,
    t: card.eventTitle,
    d: card.date,
    h: card.time,
    a: card.area,
    g: card.category,
    c: card.coverId,
    n: card.hostFirstName,
    m: card.members,
    s: card.targetSize,
    x: card.closed ? 1 : 0,
    k: replyToken,
  };
  return `c=${toBase64Url(JSON.stringify(compact))}`;
}

export function decodeCardFragment(hash: string): { card: InviteCard; replyToken: string } | null {
  const raw = new URLSearchParams(hash.replace(/^#/, '')).get('c');
  const text = raw ? fromBase64Url(raw) : null;
  if (!text) return null;
  try {
    const o = JSON.parse(text) as Record<string, unknown>;
    if (o.v !== 1 || typeof o.k !== 'string' || !REPLY_TOKEN.test(o.k)) return null;
    const card = sanitizeCard({
      eventId: o.e,
      eventTitle: o.t,
      date: o.d,
      time: o.h,
      area: o.a,
      category: o.g,
      coverId: o.c,
      hostFirstName: o.n,
      members: o.m,
      targetSize: o.s,
      closed: o.x === 1,
    });
    return card ? { card, replyToken: o.k } : null;
  } catch {
    return null;
  }
}

/** The invite link friends receive: opens on any device, with or without a server. */
export function inviteShareUrl(origin: string, inviteId: string, card: InviteCard | null, replyToken: string | undefined): string {
  const base = `${origin}/i/${inviteId}`;
  return card && replyToken ? `${base}#${encodeCardFragment(card, replyToken)}` : base;
}

/** The reply link a guest sends back when there is no server. */
export function inviteReplyUrl(origin: string, inviteId: string, reply: InviteReply, replyToken: string): string {
  const payload = { v: 1, n: reply.name, s: reply.status, t: reply.at, k: replyToken };
  return `${origin}/i/${inviteId}/r#a=${toBase64Url(JSON.stringify(payload))}`;
}

export function decodeReplyFragment(hash: string): { reply: InviteReply; replyToken: string } | null {
  const raw = new URLSearchParams(hash.replace(/^#/, '')).get('a');
  const text = raw ? fromBase64Url(raw) : null;
  if (!text) return null;
  try {
    const o = JSON.parse(text) as Record<string, unknown>;
    if (o.v !== 1 || typeof o.k !== 'string' || !REPLY_TOKEN.test(o.k)) return null;
    const clean = sanitizeReply({ name: o.n, status: o.s });
    const at = typeof o.t === 'string' && !Number.isNaN(Date.parse(o.t)) ? new Date(o.t).toISOString() : new Date().toISOString();
    return clean ? { reply: { ...clean, at }, replyToken: o.k } : null;
  } catch {
    return null;
  }
}
