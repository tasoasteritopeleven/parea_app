// @vitest-environment node
import { afterEach, describe, expect, it } from 'vitest';
import {
  addRoomMember,
  applyAuthoritativeMembers,
  chatMembersOf,
  ensureDirect,
  ensureDirectTrusted,
  ensureGroup,
  ensureGroupTrusted,
  getRoom,
  identitiesFor,
  isChatMember,
  isChatMemberAny,
  isChatMemberAsync,
  isRoomHost,
  onMemberRemoved,
  openChatRoomsDb,
  reloadChatRooms,
  rememberChatMembers,
  removeRoomMember,
  setFirestoreRoomLookupForTests,
  useChatRoomsDb,
} from './chatMembership';
import { createHold, decideHold, markMemberPaid, openTicketHoldsDb, readHoldForMember } from './ticketHolds';

afterEach(() => {
  setFirestoreRoomLookupForTests(null);
  useChatRoomsDb(null);
});

describe('chat membership for calls and rooms', () => {
  it('lets seeded group members in, and nobody else', () => {
    expect(isChatMember('g-nn1', 'u1')).toBe(true);
    expect(isChatMember('conv_g-nn1', 'u2')).toBe(true);
    expect(isChatMember('g2', 'u1')).toBe(true);
    expect(isChatMember('conv_g2', 'u3')).toBe(true);
    expect(isChatMember('g-nn1', 'stranger')).toBe(false);
    expect(isChatMember('unknown_room', 'u1')).toBe(false);
  });

  it('lets a trusted server path replace members for a live group', () => {
    rememberChatMembers('g_live2', ['host', 'ana']);
    expect(isChatMember('g_live2', 'ana')).toBe(true);
    expect(isChatMember('conv_g_live2', 'host')).toBe(true);
    expect(isChatMember('unknown_room', 'host')).toBe(false);
  });

  it('opens a new group for its host and admits people who join later', () => {
    expect(ensureGroup('g_new_room', 'hostA')).toBe('created');
    expect(isChatMember('g_new_room', 'hostA')).toBe(true);
    expect(isChatMemberAny('conv_g_new_room', ['hostA'])).toBe(true);
    expect(isChatMember('conv_g_new_room', 'friend')).toBe(false);
    expect(addRoomMember('g_new_room', 'friend', ['friend'])).toBe('forbidden');
    expect(addRoomMember('g_new_room', 'friend', ['hostA'])).toBe('ok');
    expect(isChatMember('g_new_room', 'friend')).toBe(true);
    expect(isChatMemberAny('conv_g_new_room', ['friend'])).toBe(true);
    expect(addRoomMember('g_new_room', 'stranger', ['other'])).toBe('forbidden');
    expect(removeRoomMember('g_new_room', 'friend', ['friend'])).toBe('ok');
    expect(isChatMember('g_new_room', 'friend')).toBe(false);
    expect(isRoomHost('g_new_room', ['hostA'])).toBe(true);
  });

  it('opens a direct chat for the two people in it, not a third', () => {
    expect(ensureDirect('conv_dm_host_peer', ['host'], 'peer')).toBe('ok');
    expect(isChatMember('conv_dm_host_peer', 'host')).toBe(true);
    expect(isChatMember('conv_dm_host_peer', 'peer')).toBe(true);
    expect(isChatMemberAny('conv_dm_host_peer', ['peer'])).toBe(true);
    expect(ensureDirect('conv_dm_host_peer', ['stranger'], 'peer')).toBe('forbidden');
  });

  it('lets the host add a member who then passes admission under the conv_ alias', () => {
    expect(ensureGroup('g_host_add', 'hostA')).toBe('created');
    expect(addRoomMember('g_host_add', 'guest', ['hostA'])).toBe('ok');
    expect(isChatMemberAny('conv_g_host_add', ['guest'])).toBe(true);
    expect(isChatMemberAny('conv_g_host_add', ['stranger'])).toBe(false);
  });

  it('treats a Firebase uid linked by a verified email as the seed member', () => {
    expect(identitiesFor({ uid: 'firebase-alex', email: 'alex@nakamas.demo', emailVerified: true })).toEqual(['firebase-alex', 'u1']);
    expect(isChatMemberAny('g-nn1', identitiesFor({ uid: 'firebase-alex', email: 'alex@nakamas.demo', emailVerified: true }))).toBe(true);
    expect(isChatMemberAny('g-nn1', identitiesFor({ uid: 'firebase-stranger', email: 'nobody@example.com', emailVerified: true }))).toBe(false);
  });

  it('does not grant seed membership from an unverified email', () => {
    expect(identitiesFor({ uid: 'firebase-alex', email: 'alex@nakamas.demo' })).toEqual(['firebase-alex']);
    expect(identitiesFor({ uid: 'firebase-alex', email: 'alex@nakamas.demo', emailVerified: false })).toEqual(['firebase-alex']);
    expect(isChatMemberAny('g-nn1', identitiesFor({ uid: 'firebase-alex', email: 'alex@nakamas.demo' }))).toBe(false);
    expect(isChatMemberAny('g-nn1', identitiesFor({ uid: 'firebase-alex', email: 'alex@nakamas.demo', emailVerified: false }))).toBe(false);
  });

  it('seeds calendar groups with the full authorized roster before holds', () => {
    expect(chatMembersOf('g-cal-5').sort()).toEqual(['u1', 'u2', 'u3']);
    expect(isRoomHost('g-cal-5', ['u1'])).toBe(true);
    expect(ensureGroup('g-cal-5', 'u1')).toBe('exists');
    expect(chatMembersOf('g-cal-5').sort()).toEqual(['u1', 'u2', 'u3']);
  });

  it('refuses self-enrollment onto a room the caller is not already in', () => {
    expect(ensureGroup('g_self_join', 'hostA')).toBe('created');
    expect(addRoomMember('g_self_join', 'stranger', ['stranger'])).toBe('forbidden');
    expect(isChatMember('g_self_join', 'stranger')).toBe(false);
    expect(addRoomMember('g_self_join', 'hostA', ['hostA'])).toBe('ok');
  });

  it('drops membership hooks so sockets can be kicked after a leave', () => {
    rememberChatMembers('g_kick', ['u1', 'u2']);
    const seen: string[] = [];
    const off = onMemberRemoved((roomId, userId) => seen.push(`${roomId}:${userId}`));
    expect(removeRoomMember('g_kick', 'u2', ['u1'])).toBe('ok');
    expect(seen).toEqual(['g_kick:u2']);
    expect(isChatMember('g_kick', 'u2')).toBe(false);
    off();
  });

  it('keeps membership across a restart so a member can read and pay a hold without opening chat', () => {
    const roomsDb = openChatRoomsDb(':memory:');
    useChatRoomsDb(roomsDb);
    expect(ensureGroup('g_restart_hold', 'u1')).toBe('created');
    expect(addRoomMember('g_restart_hold', 'u2', ['u1'])).toBe('ok');
    const holds = openTicketHoldsDb(':memory:');
    const card = { eventTitle: 'Restart', date: '2026-12-12', time: '21:30', area: 'Γκάζι', seats: 2, unitPrice: 12.5, hostFirstName: 'Αλέξης' };
    const { id, venueKey } = createHold(holds, card, 'h'.repeat(32), new Date(), {
      groupId: 'g_restart_hold',
      members: chatMembersOf('g_restart_hold'),
      hostId: 'u1',
    });
    expect(decideHold(holds, id, venueKey, 'confirmed', '')).toMatchObject({ status: 'confirmed' });
    reloadChatRooms(roomsDb);
    expect(isChatMember('g_restart_hold', 'u2')).toBe(true);
    const liveNow = (uid: string) => isChatMember('g_restart_hold', uid);
    expect(readHoldForMember(holds, 'g_restart_hold', ['u2'], liveNow)).toMatchObject({ id });
    expect(markMemberPaid(holds, 'g_restart_hold', ['u2'], id, liveNow)).toMatchObject({
      payments: { u2: 'paid' },
    });
  });

  it('drops members Firestore removed instead of only merging adds', async () => {
    rememberChatMembers('g_fb_revoke', ['real-host', 'departed']);
    const seen: string[] = [];
    const off = onMemberRemoved((roomId, userId) => seen.push(`${roomId}:${userId}`));
    setFirestoreRoomLookupForTests(async () => ['real-host', 'still-here']);
    await expect(
      ensureGroupTrusted('g_fb_revoke', 'real-host', { token: 't', projectId: 'p', identities: ['real-host'] }),
    ).resolves.toBe('exists');
    expect(chatMembersOf('g_fb_revoke').sort()).toEqual(['real-host', 'still-here']);
    expect(isChatMember('g_fb_revoke', 'departed')).toBe(false);
    expect(seen).toEqual(['g_fb_revoke:departed']);
    off();
  });

  it('admits a Firestore member who is missing from an existing local room, then signals from that roster', async () => {
    rememberChatMembers('g_fb_call', ['host']);
    setFirestoreRoomLookupForTests(async () => ['host', 'guest']);
    await expect(
      isChatMemberAsync('g_fb_call', 'guest', { token: 't', projectId: 'p', identities: ['guest'] }),
    ).resolves.toBe(true);
    expect(isChatMemberAny('g_fb_call', ['guest'])).toBe(true);
    expect(chatMembersOf('g_fb_call').sort()).toEqual(['guest', 'host']);
    expect(isChatMemberAny('g_fb_call', ['guest'])).toBe(true);
  });

  it('invalidates a revoked Firebase member so later admission and signaling fail', async () => {
    rememberChatMembers('g_fb_signal', ['host', 'guest']);
    setFirestoreRoomLookupForTests(async () => ['host']);
    await expect(
      isChatMemberAsync('g_fb_signal', 'guest', { token: 't', projectId: 'p', identities: ['guest'] }),
    ).resolves.toBe(false);
    expect(isChatMemberAny('g_fb_signal', ['guest'])).toBe(false);
    expect(applyAuthoritativeMembers('g_fb_signal', ['host']).members.has('guest')).toBe(false);
  });

  it('refuses to create a local room that would skip Firebase membership', async () => {
    setFirestoreRoomLookupForTests(async () => ['real-host', 'real-member']);
    await expect(
      ensureGroupTrusted('g_fb_skip', 'attacker', { token: 't', projectId: 'p', identities: ['attacker'] }),
    ).resolves.toBe('forbidden');
    expect(isChatMember('g_fb_skip', 'attacker')).toBe(false);
    await expect(
      ensureGroupTrusted('g_fb_ok', 'real-member', { token: 't', projectId: 'p', identities: ['real-member'] }),
    ).resolves.toBe('created');
    expect(chatMembersOf('g_fb_ok').sort()).toEqual(['real-host', 'real-member']);
    await expect(
      ensureDirectTrusted('dm_fb_skip', ['attacker'], 'peer', { token: 't', projectId: 'p' }),
    ).resolves.toBe('forbidden');
    expect(isChatMember('dm_fb_skip', 'attacker')).toBe(false);
  });

  it('does not re-enroll a departed member from a stale local roster', () => {
    rememberChatMembers('g_stale_sync', ['u1', 'u2']);
    expect(removeRoomMember('g_stale_sync', 'u2', ['u2'])).toBe('ok');
    expect(addRoomMember('g_stale_sync', 'u2', ['u2'])).toBe('forbidden');
    expect(isChatMember('g_stale_sync', 'u2')).toBe(false);
    expect(addRoomMember('g_stale_sync', 'u2', ['u1'])).toBe('ok');
  });

  it('does not let a member change room type or steal the host', async () => {
    rememberChatMembers('g_own', ['host', 'member']);
    const switched = applyAuthoritativeMembers('g_own', ['member', 'host'], { kind: 'direct' });
    expect(switched.kind).toBe('group');
    expect(switched.hostId).toBe('host');
    const restored = applyAuthoritativeMembers('g_own', ['member', 'host'], { kind: 'group' });
    expect(restored.kind).toBe('group');
    expect(restored.hostId).toBe('host');
    setFirestoreRoomLookupForTests(async () => ['member', 'host']);
    await expect(ensureDirectTrusted('g_own', ['member'], 'host', { token: 't', projectId: 'p' })).resolves.toBe('ok');
    expect(getRoom('g_own')?.kind).toBe('group');
    expect(getRoom('g_own')?.hostId).toBe('host');
  });

  it('enrolls authorized initial members when a new room is created, not on a later retry', () => {
    expect(ensureGroup('g_accept', 'host', ['guest', 'host'])).toBe('created');
    expect(chatMembersOf('g_accept').sort()).toEqual(['guest', 'host']);
    expect(isChatMember('g_accept', 'guest')).toBe(true);
    const holds = openTicketHoldsDb(':memory:');
    const card = {
      eventTitle: 'Concert',
      date: '2026-12-12',
      time: '21:30',
      area: 'Γκάζι',
      seats: 2,
      unitPrice: 12.5,
      hostFirstName: 'Μαρία',
    };
    const { id } = createHold(holds, card, 'h'.repeat(32), new Date(), {
      groupId: 'g_accept',
      members: chatMembersOf('g_accept'),
      hostId: 'host',
    });
    expect(id).toMatch(/^hold_/);
    expect(readHoldForMember(holds, 'g_accept', ['guest'], (uid) => isChatMember('g_accept', uid))).toMatchObject({
      id,
      seats: 2,
    });
    expect(ensureGroup('g_accept', 'host', ['guest', 'other'])).toBe('exists');
    expect(addRoomMember('g_accept', 'other', ['other'])).toBe('forbidden');
    expect(chatMembersOf('g_accept').sort()).toEqual(['guest', 'host']);
  });

  it('drops a departed member from the live roster used for holds', () => {
    rememberChatMembers('g_depart', ['u1', 'u2', 'u3']);
    expect(removeRoomMember('g_depart', 'u3', ['u3'])).toBe('ok');
    expect(chatMembersOf('g_depart').sort()).toEqual(['u1', 'u2']);
    expect(isRoomHost('g_depart', ['u1'])).toBe(true);
  });
});
