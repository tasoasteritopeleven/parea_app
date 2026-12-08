/**
 * Who may join a chat room or a group call, and who may create a venue hold.
 * Seeded groups start here; create/join/leave (authenticated) replace that
 * roster. Firebase can still confirm chatRooms/{id}.memberIds with the
 * caller's ID token. Unknown rooms stay closed until someone creates them.
 *
 * Live mutations persist to SQLite so a restart does not drop user-created
 * rooms or membership changes that venue holds still point at.
 */
import fs from 'node:fs';
import path from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { mockCalendarPlanGroups } from '../src/data/mockCalendarPlan.ts';
import { mockConversations } from '../src/data/mockChatData.ts';
import { mockGroups } from '../src/data/mockGroups.ts';
import { mockOutingGroups } from '../src/data/mockOutings.ts';
import { resolveMockUserIdByEmail } from '../src/data/mockUserEmails.ts';
import { runtimeDir } from './runtimeDir.ts';

const ROOM_ID = /^[A-Za-z0-9:_-]{1,128}$/;
const USER_ID = /^[A-Za-z0-9_-]{1,64}$/;

export interface ChatRoom {
  id: string;
  kind: 'group' | 'direct';
  hostId: string | null;
  members: Set<string>;
}

const rooms = new Map<string, ChatRoom>();
let persistDb: DatabaseSync | null = null;
const memberRemovedHooks: Array<(roomId: string, userId: string) => void> = [];

export function aliases(conversationId: string): string[] {
  const ids = [conversationId];
  if (conversationId.startsWith('conv_')) ids.push(conversationId.slice(5));
  else ids.push(`conv_${conversationId}`);
  return ids;
}

function index(room: ChatRoom) {
  for (const id of aliases(room.id)) rooms.set(id, room);
}

export function getRoom(conversationId: string): ChatRoom | undefined {
  for (const id of aliases(conversationId)) {
    const room = rooms.get(id);
    if (room) return room;
  }
  return undefined;
}

function persistRoom(room: ChatRoom) {
  if (!persistDb) return;
  persistDb
    .prepare('INSERT OR REPLACE INTO chat_rooms (id, kind, host_id, members) VALUES (?, ?, ?, ?)')
    .run(room.id, room.kind, room.hostId, JSON.stringify([...room.members]));
}

function putRoom(room: ChatRoom): ChatRoom {
  index(room);
  persistRoom(room);
  return room;
}

function seed() {
  for (const group of [...mockGroups, ...mockOutingGroups, ...mockCalendarPlanGroups]) {
    putRoom({ id: group.id, kind: 'group', hostId: group.hostId ?? group.members[0] ?? null, members: new Set(group.members) });
  }
  for (const conversation of mockConversations) {
    if (getRoom(conversation.id)) {
      for (const id of conversation.participantUserIds) getRoom(conversation.id)!.members.add(id);
      persistRoom(getRoom(conversation.id)!);
      continue;
    }
    putRoom({
      id: conversation.id,
      kind: conversation.type === 'direct' ? 'direct' : 'group',
      hostId: conversation.groupId ? (getRoom(conversation.groupId)?.hostId ?? conversation.participantUserIds[0] ?? null) : null,
      members: new Set(conversation.participantUserIds),
    });
  }
}

function restoreFrom(db: DatabaseSync) {
  const rows = db.prepare('SELECT id, kind, host_id, members FROM chat_rooms').all() as {
    id: string;
    kind: string;
    host_id: string | null;
    members: string;
  }[];
  for (const row of rows) {
    let members: string[] = [];
    try {
      members = JSON.parse(row.members) as string[];
    } catch {
      members = [];
    }
    if (!Array.isArray(members)) members = [];
    const kind: ChatRoom['kind'] = row.kind === 'direct' ? 'direct' : 'group';
    index({ id: row.id, kind, hostId: row.host_id, members: new Set(members.filter((id) => USER_ID.test(id))) });
  }
}

export function openChatRoomsDb(file = path.join(runtimeDir(), 'chat-rooms.db')): DatabaseSync {
  if (file !== ':memory:') fs.mkdirSync(path.dirname(file), { recursive: true });
  const db = new DatabaseSync(file);
  db.exec(`
    CREATE TABLE IF NOT EXISTS chat_rooms (
      id TEXT PRIMARY KEY NOT NULL,
      kind TEXT NOT NULL,
      host_id TEXT,
      members TEXT NOT NULL DEFAULT '[]'
    );
  `);
  return db;
}

/** Attach SQLite and overlay persisted rooms on the seed roster. Pass null to detach. */
export function useChatRoomsDb(db: DatabaseSync | null): void {
  persistDb = db;
  if (db) restoreFrom(db);
}

/** Process-restart stand-in: re-seed fixtures, then overlay the persisted rooms. */
export function reloadChatRooms(db: DatabaseSync = persistDb!): void {
  rooms.clear();
  const previous = persistDb;
  persistDb = null;
  seed();
  persistDb = previous ?? db;
  restoreFrom(db);
}

seed();

export function onMemberRemoved(hook: (roomId: string, userId: string) => void): () => void {
  memberRemovedHooks.push(hook);
  return () => {
    const i = memberRemovedHooks.indexOf(hook);
    if (i >= 0) memberRemovedHooks.splice(i, 1);
  };
}

/** Canonical ids for one signed-in person: Firebase uid plus a linked seed id from the verified email. */
export function identitiesFor(
  actor: { uid: string; email?: string | null; emailVerified?: boolean } | string,
): string[] {
  if (typeof actor === 'string') return USER_ID.test(actor) ? [actor] : [];
  const ids = [actor.uid];
  if (actor.emailVerified === true) {
    const linked = resolveMockUserIdByEmail(actor.email);
    if (linked && linked !== actor.uid) ids.push(linked);
  }
  return ids.filter((id) => USER_ID.test(id) || ROOM_ID.test(id)).filter((id, i, all) => all.indexOf(id) === i);
}

export function isChatMember(conversationId: string, userId: string): boolean {
  return Boolean(getRoom(conversationId)?.members.has(userId));
}

export function isChatMemberAny(conversationId: string, identities: readonly string[]): boolean {
  const room = getRoom(conversationId);
  return Boolean(room && identities.some((id) => room.members.has(id)));
}

export function isRoomHost(conversationId: string, identities: readonly string[]): boolean {
  const room = getRoom(conversationId);
  return Boolean(room?.hostId && identities.includes(room.hostId));
}

export function chatMembersOf(conversationId: string): string[] {
  return [...(getRoom(conversationId)?.members ?? [])];
}

/** Test/trusted server paths — replaces the roster (does not union). */
export function rememberChatMembers(conversationId: string, userIds: readonly string[]): void {
  putRoom({
    id: conversationId,
    kind: conversationId.includes('dm') ? 'direct' : 'group',
    hostId: conversationId.includes('dm') ? null : (userIds[0] ?? null),
    members: new Set(userIds),
  });
}

/** Replace the local roster with an authoritative one. People who were dropped are kicked. */
export function applyAuthoritativeMembers(
  conversationId: string,
  memberIds: readonly string[],
  opts?: { kind?: ChatRoom['kind'] },
): ChatRoom {
  const next = new Set(memberIds.filter((id) => USER_ID.test(id)));
  const existing = getRoom(conversationId);
  if (existing) {
    // Existing rooms keep their kind and host. A member cannot turn a group
    // into a DM (which would clear the host) or restore host by roster order.
    const removed = [...existing.members].filter((id) => !next.has(id));
    for (const id of [...existing.members]) if (!next.has(id)) existing.members.delete(id);
    for (const id of next) existing.members.add(id);
    if (existing.hostId && !existing.members.has(existing.hostId)) {
      existing.hostId = [...existing.members][0] ?? null;
    }
    persistRoom(existing);
    for (const userId of removed) {
      for (const hook of memberRemovedHooks) hook(existing.id, userId);
    }
    return existing;
  }
  const kind = opts?.kind ?? (conversationId.includes('dm') ? 'direct' : 'group');
  const hostId = kind === 'direct' ? null : ([...next][0] ?? null);
  return putRoom({ id: conversationId, kind, hostId, members: next });
}

export function ensureGroup(
  id: string,
  hostId: string,
  extras: readonly string[] = [],
): 'created' | 'exists' | 'invalid' {
  if (!ROOM_ID.test(id) || !USER_ID.test(hostId)) return 'invalid';
  const existing = getRoom(id);
  if (existing) return 'exists';
  const members = new Set([hostId, ...extras.filter((uid) => USER_ID.test(uid))]);
  putRoom({ id, kind: 'group', hostId, members });
  return 'created';
}

export type FirestoreRoomLookup = (conversationId: string, token: string, projectId: string) => Promise<string[] | 'missing'>;

let firestoreLookup: FirestoreRoomLookup = defaultFirestoreLookup;

export function setFirestoreRoomLookupForTests(fn: FirestoreRoomLookup | null): void {
  firestoreLookup = fn ?? defaultFirestoreLookup;
}

type FirestoreMemberIds = {
  fields?: { memberIds?: { arrayValue?: { values?: { stringValue?: string }[] } } };
};

async function defaultFirestoreLookup(conversationId: string, token: string, projectId: string): Promise<string[] | 'missing'> {
  const docs = aliases(conversationId).flatMap((id) => [
    `chatRooms/${encodeURIComponent(id)}`,
    `groups/${encodeURIComponent(id)}`,
  ]);
  for (const path of docs) {
    const url = `https://firestore.googleapis.com/v1/projects/${encodeURIComponent(projectId)}/databases/(default)/documents/${path}`;
    try {
      const res = await fetch(url, { headers: { Authorization: `Bearer ${token}` }, signal: AbortSignal.timeout(1500) });
      if (res.status === 404) continue;
      if (!res.ok) continue;
      const body = (await res.json()) as FirestoreMemberIds;
      const ids = body.fields?.memberIds?.arrayValue?.values?.map((v) => v.stringValue).filter((id): id is string => Boolean(id)) ?? [];
      return ids;
    } catch {
      /* fail closed for this document */
    }
  }
  return 'missing';
}

export async function ensureGroupTrusted(
  id: string,
  hostId: string,
  opts?: { token?: string | null; projectId?: string; identities?: readonly string[]; extras?: readonly string[] },
): Promise<'created' | 'exists' | 'invalid' | 'forbidden'> {
  if (!ROOM_ID.test(id) || !USER_ID.test(hostId)) return 'invalid';
  const identities = opts?.identities?.length ? opts.identities : [hostId];
  if (opts?.token && opts.projectId) {
    const remote = await firestoreLookup(id, opts.token, opts.projectId);
    if (remote !== 'missing') {
      const existed = Boolean(getRoom(id));
      applyAuthoritativeMembers(id, remote, { kind: 'group' });
      if (!identities.some((i) => remote.includes(i))) return 'forbidden';
      return existed ? 'exists' : 'created';
    }
  }
  return ensureGroup(id, hostId, opts?.extras);
}

export function addRoomMember(
  id: string,
  userId: string,
  by: readonly string[],
): 'ok' | 'not_found' | 'forbidden' | 'invalid' {
  if (!USER_ID.test(userId)) return 'invalid';
  const room = getRoom(id);
  if (!room) return 'not_found';
  if (room.kind === 'direct') return 'forbidden';
  const already = room.members.has(userId);
  const host = Boolean(room.hostId && by.includes(room.hostId));
  const self = by.includes(userId);
  // Existing members may re-admit themselves (reload). New seats need the host.
  if (already && self) return 'ok';
  if (!host) return 'forbidden';
  room.members.add(userId);
  persistRoom(room);
  return 'ok';
}

export function removeRoomMember(
  id: string,
  userId: string,
  by: readonly string[],
): 'ok' | 'not_found' | 'forbidden' {
  const room = getRoom(id);
  if (!room) return 'not_found';
  const host = Boolean(room.hostId && by.includes(room.hostId));
  const self = by.includes(userId);
  if (!host && !self) return 'forbidden';
  room.members.delete(userId);
  if (room.hostId === userId) room.hostId = [...room.members][0] ?? null;
  persistRoom(room);
  for (const hook of memberRemovedHooks) hook(room.id, userId);
  return 'ok';
}

export function ensureDirect(id: string, actorIds: readonly string[], peerId: string): 'ok' | 'forbidden' | 'invalid' {
  if (!ROOM_ID.test(id) || !USER_ID.test(peerId) || actorIds.length < 1) return 'invalid';
  if (actorIds.includes(peerId)) return 'invalid';
  const existing = getRoom(id);
  if (existing) {
    if (!actorIds.some((a) => existing.members.has(a))) return 'forbidden';
    return 'ok';
  }
  putRoom({ id, kind: 'direct', hostId: null, members: new Set([actorIds[0], peerId]) });
  return 'ok';
}

export async function ensureDirectTrusted(
  id: string,
  actorIds: readonly string[],
  peerId: string,
  opts?: { token?: string | null; projectId?: string },
): Promise<'ok' | 'forbidden' | 'invalid'> {
  if (opts?.token && opts.projectId) {
    const remote = await firestoreLookup(id, opts.token, opts.projectId);
    if (remote !== 'missing') {
      applyAuthoritativeMembers(id, remote, { kind: 'direct' });
      if (!actorIds.some((a) => remote.includes(a))) return 'forbidden';
      return 'ok';
    }
  }
  return ensureDirect(id, actorIds, peerId);
}

export async function isChatMemberAsync(
  conversationId: string,
  userId: string,
  opts?: { token?: string | null; projectId?: string; identities?: readonly string[] },
): Promise<boolean> {
  const identities = opts?.identities?.length ? opts.identities : [userId];
  if (opts?.token && opts.projectId) {
    const remote = await firestoreLookup(conversationId, opts.token, opts.projectId);
    if (remote !== 'missing') {
      applyAuthoritativeMembers(conversationId, remote);
      return identities.some((id) => remote.includes(id));
    }
  }
  return isChatMemberAny(conversationId, identities);
}
