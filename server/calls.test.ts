// @vitest-environment node
import { createHmac } from 'node:crypto';
import { describe, expect, it } from 'vitest';
import { CALL_MAX_PEERS, CallRegistry, PendingCallJoinGate, iceServersFromEnv, sanitizeCallSignal } from './calls';

const member = (peerId: string, userId = peerId, mode: 'video' | 'audio' = 'video', joinedAt = 0) => ({ peerId, userId, mode, joinedAt });

describe('group calls — signaling registry', () => {
  it('tells a newcomer who is in, says when a call starts, and caps the mesh', () => {
    const reg = new CallRegistry();
    const first = reg.join('c1', member('s1', 'u1', 'audio', 1));
    expect(first).toEqual({ ok: true, peers: [], started: true });
    const second = reg.join('c1', member('s2', 'u2', 'video', 2));
    expect(second.ok && second.peers.map((p) => p.peerId)).toEqual(['s1']);
    expect(second.ok && second.started).toBe(false);
    expect(reg.state('c1')).toEqual({ conversationId: 'c1', count: 2, mode: 'audio', startedBy: 'u1', userIds: ['u1', 'u2'] });
    for (let i = 3; i <= CALL_MAX_PEERS; i++) reg.join('c1', member(`s${i}`));
    expect(reg.join('c1', member('late'))).toEqual({ ok: false, reason: 'full' });
    // Re-joining from the same socket is not «full».
    expect(reg.join('c1', member('s1', 'u1')).ok).toBe(true);
  });

  it('cleans up on leave and on disconnect', () => {
    const reg = new CallRegistry();
    reg.join('c1', member('s1'));
    reg.join('c2', member('s1'));
    reg.join('c2', member('s2'));
    expect(reg.leaveAll('s1').sort()).toEqual(['c1', 'c2']);
    expect(reg.state('c1').count).toBe(0);
    expect(reg.has('c2', 's2')).toBe(true);
    expect(reg.leave('c2', 's2')).toBe(true);
    expect(reg.leave('c2', 's2')).toBe(false);
  });

  it('relays only WebRTC descriptions and candidates, bounded', () => {
    expect(sanitizeCallSignal({ description: { type: 'offer', sdp: 'v=0' }, extra: 1 })).toEqual({ description: { type: 'offer', sdp: 'v=0' } });
    expect(sanitizeCallSignal({ description: { type: 'rollback' } })).toEqual({ description: { type: 'rollback' } });
    expect(sanitizeCallSignal({ description: { type: 'pranswer', sdp: 'x' } })).toBeNull();
    expect(sanitizeCallSignal({ description: { type: 'offer', sdp: 'x'.repeat(20_000) } })).toBeNull();
    expect(sanitizeCallSignal({ candidate: { candidate: 'candidate:1 1 udp 1 1.2.3.4 9 typ host', sdpMid: '0', sdpMLineIndex: 0 } })).toEqual({
      candidate: { candidate: 'candidate:1 1 udp 1 1.2.3.4 9 typ host', sdpMid: '0', sdpMLineIndex: 0, usernameFragment: null },
    });
    expect(sanitizeCallSignal({ candidate: { candidate: 42 } })).toBeNull();
    expect(sanitizeCallSignal('hello')).toBeNull();
  });
});

describe('pending call joins during membership lookup', () => {
  it('does not register a caller who left before a deferred lookup finished', async () => {
    const gate = new PendingCallJoinGate();
    const reg = new CallRegistry();
    const token = gate.begin('s1', 'g1');
    let resolveLookup!: (id: string | null) => void;
    const lookup = new Promise<string | null>((resolve) => {
      resolveLookup = resolve;
    });
    const finish = (async () => {
      const id = await lookup;
      if (!gate.stillPending('s1', 'g1', token) || !id) return false;
      reg.join('g1', member('s1', 'u1', 'video', 1));
      return true;
    })();
    gate.cancel('s1', 'g1');
    resolveLookup('g1');
    expect(await finish).toBe(false);
    expect(reg.state('g1').count).toBe(0);
  });

  it('does not register a caller who disconnected before a deferred lookup finished', async () => {
    const gate = new PendingCallJoinGate();
    const reg = new CallRegistry();
    const token = gate.begin('s1', 'g1');
    let resolveLookup!: (id: string | null) => void;
    const lookup = new Promise<string | null>((resolve) => {
      resolveLookup = resolve;
    });
    const finish = (async () => {
      const id = await lookup;
      const connected = false;
      if (!gate.stillPending('s1', 'g1', token) || !connected || !id) return false;
      reg.join('g1', member('s1', 'u1', 'video', 1));
      return true;
    })();
    gate.cancelAll('s1');
    resolveLookup('g1');
    expect(await finish).toBe(false);
    expect(reg.has('g1', 's1')).toBe(false);
  });

  it('keeps a later join when an earlier lookup for the same room is cancelled', async () => {
    const gate = new PendingCallJoinGate();
    const first = gate.begin('s1', 'g1');
    gate.cancel('s1', 'g1');
    const second = gate.begin('s1', 'g1');
    expect(gate.stillPending('s1', 'g1', first)).toBe(false);
    expect(gate.stillPending('s1', 'g1', second)).toBe(true);
  });
});

describe('group calls — ICE servers', () => {
  it('defaults to a public STUN server and adds short-lived TURN credentials when configured', () => {
    expect(iceServersFromEnv({}, 'u1')).toEqual([{ urls: ['stun:stun.l.google.com:19302'] }]);
    const now = 1_700_000_000_000;
    const env = { TURN_URLS: 'turn:turn.example.org:3478,turns:turn.example.org:5349', TURN_SECRET: 's3cret', TURN_TTL_SECONDS: '600' };
    const [, turn] = iceServersFromEnv(env, 'u1', now);
    expect(turn.urls).toEqual(['turn:turn.example.org:3478', 'turns:turn.example.org:5349']);
    expect(turn.username).toBe(`${now / 1000 + 600}:u1`);
    expect(turn.credential).toBe(createHmac('sha1', 's3cret').update(turn.username!).digest('base64'));
    // Junk URLs are ignored; static credentials are an alternative to the secret.
    expect(iceServersFromEnv({ STUN_URLS: 'http://x, stun:ok.example:3478' }, 'u1')).toEqual([{ urls: ['stun:ok.example:3478'] }]);
    expect(iceServersFromEnv({ TURN_URLS: 'turn:t.example:3478', TURN_USERNAME: 'a', TURN_CREDENTIAL: 'b' }, 'u1')[1]).toEqual({
      urls: ['turn:t.example:3478'],
      username: 'a',
      credential: 'b',
    });
  });
});
