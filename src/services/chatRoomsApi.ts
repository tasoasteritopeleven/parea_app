/**
 * Trusted chat-room membership on the app's server (calls + venue holds).
 * Fails soft on static hosting: those builds have no Socket.IO either.
 */
import { identityHeaders, jsonInit, softCall } from './softApi';

export async function ensureGroupRoom(
  groupId: string,
  me: string,
  memberIds: readonly string[] = [],
): Promise<'created' | 'exists' | false> {
  const res = await softCall(`/api/chat-rooms/${encodeURIComponent(groupId)}`, {
    method: 'PUT',
    ...jsonInit({ kind: 'group', memberIds: [...memberIds] }, await identityHeaders(me)),
  });
  if (res?.status === 201) return 'created';
  if (res?.status === 200) return 'exists';
  return false;
}

/** Host may add the initial roster only when the room was just created. */
export function membersToEnrollOnCreate(created: boolean, me: string, memberIds: readonly string[] = []): string[] {
  if (!created) return [];
  return [...new Set(memberIds)].filter((id) => id !== me);
}

export async function addGroupRoomMember(groupId: string, userId: string, me: string): Promise<boolean> {
  const res = await softCall(`/api/chat-rooms/${encodeURIComponent(groupId)}/members`, {
    method: 'POST',
    ...jsonInit({ userId }, await identityHeaders(me)),
  });
  return res?.status === 200;
}

export async function removeGroupRoomMember(groupId: string, userId: string, me: string): Promise<boolean> {
  const res = await softCall(`/api/chat-rooms/${encodeURIComponent(groupId)}/members/${encodeURIComponent(userId)}`, {
    method: 'DELETE',
    headers: await identityHeaders(me),
  });
  return res?.status === 200;
}

export async function ensureDirectRoom(conversationId: string, peerId: string, me: string): Promise<boolean> {
  const res = await softCall(`/api/chat-rooms/${encodeURIComponent(conversationId)}`, {
    method: 'PUT',
    ...jsonInit({ kind: 'direct', peerId }, await identityHeaders(me)),
  });
  return Boolean(res && (res.status === 200 || res.status === 201));
}

export async function readGroupRoom(
  groupId: string,
  me: string,
): Promise<{ members: string[]; hostId: string | null; seats: number } | null> {
  const res = await softCall(`/api/chat-rooms/${encodeURIComponent(groupId)}`, { headers: await identityHeaders(me) });
  if (res?.status !== 200 || !res.body || typeof res.body !== 'object') return null;
  const b = res.body as { members?: unknown; hostId?: unknown; seats?: unknown };
  const members = Array.isArray(b.members) ? b.members.filter((id): id is string => typeof id === 'string') : [];
  if (!members.length) return null;
  return {
    members,
    hostId: typeof b.hostId === 'string' ? b.hostId : null,
    seats: typeof b.seats === 'number' ? b.seats : members.length,
  };
}

/**
 * Ensure the room exists and re-admit the caller if they are already a member.
 * Initial members are enrolled only when the room is new. Opening chat or
 * retrying a hold on an existing room must not push a stale local roster.
 */
export async function syncGroupAdmission(
  groupId: string,
  me: string,
  memberIds: readonly string[] = [],
): Promise<'created' | 'exists' | false> {
  const created = await ensureGroupRoom(groupId, me, memberIds);
  await addGroupRoomMember(groupId, me, me);
  if (created === 'created') {
    for (const id of membersToEnrollOnCreate(true, me, memberIds)) {
      await addGroupRoomMember(groupId, id, me);
    }
  }
  return created;
}
