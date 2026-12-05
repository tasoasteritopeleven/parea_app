/**
 * Group calls (Φ29) — signaling only. Audio and video flow directly between
 * the participants' browsers (WebRTC, one connection per pair: fine for the
 * small groups Nakamas makes). The server never sees media; it only relays
 * the short connection messages between people already in the same chat.
 */
import { createHmac } from 'node:crypto';

/** A mesh grows as n²: up to 8 people keeps phones cool and calls clear. */
export const CALL_MAX_PEERS = 8;
const SDP_MAX = 15_000;
const CANDIDATE_MAX = 1_000;

export type CallMode = 'video' | 'audio';

export interface CallMember {
  /** The socket: one person can be in the call from two devices. */
  peerId: string;
  userId: string;
  mode: CallMode;
  joinedAt: number;
}

export interface CallState {
  conversationId: string;
  count: number;
  mode: CallMode | null;
  startedBy: string | null;
  userIds: string[];
}

/** One in-flight call_join per socket and conversation. Leave/disconnect drop it. */
export class PendingCallJoinGate {
  private seq = 0;
  private pending = new Map<string, number>();

  private key(peerId: string, conversationId: string) {
    return `${peerId}\0${conversationId}`;
  }

  begin(peerId: string, conversationId: string): number {
    const token = ++this.seq;
    this.pending.set(this.key(peerId, conversationId), token);
    return token;
  }

  stillPending(peerId: string, conversationId: string, token: number): boolean {
    return this.pending.get(this.key(peerId, conversationId)) === token;
  }

  cancel(peerId: string, conversationId: string): void {
    this.pending.delete(this.key(peerId, conversationId));
  }

  cancelAll(peerId: string): void {
    const prefix = `${peerId}\0`;
    for (const key of [...this.pending.keys()]) {
      if (key.startsWith(prefix)) this.pending.delete(key);
    }
  }
}

export class CallRegistry {
  private rooms = new Map<string, Map<string, CallMember>>();

  join(conversationId: string, member: CallMember): { ok: true; peers: CallMember[]; started: boolean } | { ok: false; reason: 'full' } {
    const room = this.rooms.get(conversationId) ?? new Map<string, CallMember>();
    if (!room.has(member.peerId) && room.size >= CALL_MAX_PEERS) return { ok: false, reason: 'full' };
    const started = room.size === 0;
    const peers = [...room.values()].filter((m) => m.peerId !== member.peerId);
    room.set(member.peerId, member);
    this.rooms.set(conversationId, room);
    return { ok: true, peers, started };
  }

  leave(conversationId: string, peerId: string): boolean {
    const room = this.rooms.get(conversationId);
    if (!room?.delete(peerId)) return false;
    if (room.size === 0) this.rooms.delete(conversationId);
    return true;
  }

  /** On disconnect: every call this socket was in. */
  leaveAll(peerId: string): string[] {
    const left: string[] = [];
    for (const conversationId of [...this.rooms.keys()]) {
      if (this.leave(conversationId, peerId)) left.push(conversationId);
    }
    return left;
  }

  has(conversationId: string, peerId: string): boolean {
    return Boolean(this.rooms.get(conversationId)?.has(peerId));
  }

  state(conversationId: string): CallState {
    const members = [...(this.rooms.get(conversationId)?.values() ?? [])].sort((a, b) => a.joinedAt - b.joinedAt);
    return {
      conversationId,
      count: members.length,
      mode: members[0]?.mode ?? null,
      startedBy: members[0]?.userId ?? null,
      userIds: [...new Set(members.map((m) => m.userId))],
    };
  }
}

export type CallSignal =
  | { description: { type: 'offer' | 'answer' | 'rollback'; sdp?: string } }
  | { candidate: { candidate: string; sdpMid?: string | null; sdpMLineIndex?: number | null; usernameFragment?: string | null } };

/** Only the two WebRTC message shapes, bounded; anything else is dropped. */
export function sanitizeCallSignal(raw: unknown): CallSignal | null {
  if (!raw || typeof raw !== 'object') return null;
  const r = raw as Record<string, unknown>;
  if (r.description && typeof r.description === 'object') {
    const d = r.description as Record<string, unknown>;
    if (d.type !== 'offer' && d.type !== 'answer' && d.type !== 'rollback') return null;
    if (d.type !== 'rollback' && (typeof d.sdp !== 'string' || d.sdp.length > SDP_MAX)) return null;
    return { description: { type: d.type, ...(typeof d.sdp === 'string' ? { sdp: d.sdp } : {}) } };
  }
  if (r.candidate && typeof r.candidate === 'object') {
    const c = r.candidate as Record<string, unknown>;
    if (typeof c.candidate !== 'string' || c.candidate.length > CANDIDATE_MAX) return null;
    const optStr = (v: unknown) => (typeof v === 'string' && v.length <= 64 ? v : null);
    const optInt = (v: unknown) => (typeof v === 'number' && Number.isInteger(v) && v >= 0 && v < 64 ? v : null);
    return {
      candidate: {
        candidate: c.candidate,
        sdpMid: optStr(c.sdpMid),
        sdpMLineIndex: optInt(c.sdpMLineIndex),
        usernameFragment: optStr(c.usernameFragment),
      },
    };
  }
  return null;
}

export interface IceServer {
  urls: string[];
  username?: string;
  credential?: string;
}

const splitUrls = (v: string | undefined) =>
  (v ?? '')
    .split(',')
    .map((u) => u.trim())
    .filter((u) => /^(stun|turns?):[^\s]{3,200}$/.test(u));

/**
 * STUN finds a direct path; TURN relays when two networks refuse each other
 * (some mobile carriers, strict offices). With TURN_SECRET the credentials
 * are short-lived (coturn «use-auth-secret»): `expiry:uid`, HMAC-SHA1.
 */
export function iceServersFromEnv(env: NodeJS.ProcessEnv, uid: string, now = Date.now()): IceServer[] {
  const stun = splitUrls(env.STUN_URLS ?? 'stun:stun.l.google.com:19302');
  const servers: IceServer[] = stun.length ? [{ urls: stun }] : [];
  const turn = splitUrls(env.TURN_URLS);
  if (turn.length) {
    if (env.TURN_SECRET) {
      const ttl = Math.min(Math.max(Number(env.TURN_TTL_SECONDS) || 6 * 3600, 300), 86_400);
      const username = `${Math.floor(now / 1000) + ttl}:${uid.replace(/[^A-Za-z0-9_-]/g, '').slice(0, 64) || 'guest'}`;
      const credential = createHmac('sha1', env.TURN_SECRET).update(username).digest('base64');
      servers.push({ urls: turn, username, credential });
    } else if (env.TURN_USERNAME && env.TURN_CREDENTIAL) {
      servers.push({ urls: turn, username: env.TURN_USERNAME, credential: env.TURN_CREDENTIAL });
    }
  }
  return servers;
}
