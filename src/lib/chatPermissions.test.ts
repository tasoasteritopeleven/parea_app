import { describe, expect, it } from 'vitest';
import { canListInboxConversation, canOpenConversation } from './chatPermissions';
import type { Conversation } from '../types/chat';
import type { User } from '../types';

const viewer = { id: 'u1', name: 'Alex' } as User;

function groupChat(over: Partial<Conversation> = {}): Conversation {
  return {
    id: 'c1',
    type: 'event_group',
    title: 'Psyrri',
    participantUserIds: ['u1', 'u2'],
    status: 'active',
    lastMessageAt: '',
    lastMessagePreview: { el: '', en: '' },
    unreadCount: 0,
    isEphemeral: false,
    canPersist: false,
    groupId: 'g1',
    eventId: 'nn1',
    ...over,
  };
}

describe('canOpenConversation', () => {
  it('denies an event group chat after the viewer leaves the live group', () => {
    const perm = canOpenConversation(viewer, groupChat(), {
      groups: [{ id: 'g1', members: ['u2'], eventId: 'nn1' }],
      companyJoinRequests: [],
    });
    expect(perm.canRead).toBe(false);
    expect(perm.canSend).toBe(false);
  });

  it('allows an event group chat while the viewer is still a member', () => {
    const perm = canOpenConversation(viewer, groupChat(), {
      groups: [{ id: 'g1', members: ['u1', 'u2'], eventId: 'nn1' }],
      companyJoinRequests: [],
    });
    expect(perm.canRead).toBe(true);
    expect(perm.canSend).toBe(true);
  });

  it('lets a member read a reported group chat but not send', () => {
    const perm = canOpenConversation(viewer, groupChat({ status: 'reported' }), {
      groups: [{ id: 'g1', members: ['u1', 'u2'], eventId: 'nn1' }],
      companyJoinRequests: [],
    });
    expect(perm.canRead).toBe(true);
    expect(perm.canSend).toBe(false);
  });

  it('denies a reported group chat after the viewer leaves the live group', () => {
    const perm = canOpenConversation(viewer, groupChat({ status: 'reported' }), {
      groups: [{ id: 'g1', members: ['u2'], eventId: 'nn1' }],
      companyJoinRequests: [],
    });
    expect(perm.canRead).toBe(false);
    expect(perm.canSend).toBe(false);
  });

  it('lets a former member read an expired group chat when the live group is gone', () => {
    const perm = canOpenConversation(viewer, groupChat({ status: 'expired' }), {
      groups: [],
      companyJoinRequests: [],
    });
    expect(perm.canRead).toBe(true);
    expect(perm.canSend).toBe(false);
  });

  it('lists a locked join request for the sender without unlocking the transcript', () => {
    const request = groupChat({
      type: 'person_to_group',
      status: 'locked',
      participantUserIds: ['u1', 'u2'],
    });
    const ctx = { groups: [{ id: 'g1', members: ['u2'], eventId: 'nn1' }], companyJoinRequests: [] };
    const perm = canOpenConversation(viewer, request, ctx);
    expect(perm.canRead).toBe(false);
    expect(perm.canSend).toBe(false);
    expect(perm.reasonIfLocked?.en).toMatch(/unlocks after the request is accepted/i);
    expect(canListInboxConversation(viewer, request, ctx)).toBe(true);
  });

  it('does not list a reported group chat after the viewer leaves', () => {
    const reported = groupChat({ status: 'reported' });
    const ctx = { groups: [{ id: 'g1', members: ['u2'], eventId: 'nn1' }], companyJoinRequests: [] };
    expect(canOpenConversation(viewer, reported, ctx).canRead).toBe(false);
    expect(canListInboxConversation(viewer, reported, ctx)).toBe(false);
  });
});
