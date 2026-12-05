// @vitest-environment node
import { describe, expect, it } from 'vitest';
import {
  cancelHold,
  cancelHoldForGroup,
  createHold,
  decideHold,
  hasActiveGroupHold,
  linkHoldToGroup,
  markMemberPaid,
  markPaidByHostKey,
  openTicketHoldsDb,
  readHold,
  readHoldForMember,
  sanitizeHoldCard,
} from './ticketHolds';
import { addRoomMember, rememberChatMembers, removeRoomMember } from './chatMembership';

const card = { eventTitle: 'Τζαζ στο Γκάζι', date: '2026-12-12', time: '21:30', area: 'Γκάζι', seats: 5, unitPrice: 12.5, hostFirstName: 'Αλέξης' };
const HOST = 'h'.repeat(32);
const live = (id: string, members: string[]) => (uid: string) => members.includes(uid);

describe('seat holds confirmed by the venue (Φ29)', () => {
  it('cleans the card and rejects nonsense', () => {
    expect(sanitizeHoldCard({ ...card, extra: 1 })).toEqual(card);
    expect(sanitizeHoldCard({ ...card, seats: 0 })).toBeNull();
    expect(sanitizeHoldCard({ ...card, date: 'soon' })).toBeNull();
    expect(sanitizeHoldCard({ ...card, unitPrice: -1 })).toBeNull();
  });

  it('the venue decides once with its key; the host reads with theirs; nobody else reads', () => {
    const db = openTicketHoldsDb(':memory:');
    const { id, venueKey } = createHold(db, card, HOST);
    expect(id).toMatch(/^hold_[a-f0-9]{24}$/);
    expect(readHold(db, id, { venue: venueKey })).toMatchObject({ status: 'pending', card });
    expect(readHold(db, id, { host: HOST })).toMatchObject({ status: 'pending' });
    expect(readHold(db, id, { venue: 'x'.repeat(32) })).toBe('forbidden');
    expect(readHold(db, id, {})).toBe('forbidden');
    expect(decideHold(db, id, HOST, 'confirmed', '')).toBe('forbidden'); // the host cannot confirm for the venue
    const done = decideHold(db, id, venueKey, 'confirmed', 'Στο όνομα Αλέξης · κωδικός 4821\u0007');
    expect(done).toMatchObject({ status: 'confirmed', note: 'Στο όνομα Αλέξης · κωδικός 4821' });
    expect(decideHold(db, id, venueKey, 'declined', '')).toBe('already_decided');
    expect(readHold(db, id, { host: HOST })).toMatchObject({ status: 'confirmed' });
  });

  it('the host can cancel; then the venue can no longer confirm', () => {
    const db = openTicketHoldsDb(':memory:');
    const { id, venueKey } = createHold(db, card, HOST);
    expect(cancelHold(db, id, 'y'.repeat(32))).toBe('forbidden');
    expect(cancelHold(db, id, HOST)).toBe('ok');
    expect(decideHold(db, id, venueKey, 'confirmed', '')).toBe('already_decided');
    expect(readHold(db, 'hold_nope', { host: HOST })).toBe('not_found');
  });

  it('members see confirmation and pay without host or venue secrets', () => {
    const db = openTicketHoldsDb(':memory:');
    const group = { groupId: 'g-pay1', members: ['u1', 'u2', 'u3'], hostId: 'u1' };
    const members = group.members;
    const { id, venueKey } = createHold(db, card, HOST, new Date(), group);
    expect(readHoldForMember(db, 'g-pay1', ['stranger'], live('g-pay1', members))).toBe('forbidden');
    expect(readHoldForMember(db, 'g-pay1', ['u2'], live('g-pay1', members))).toMatchObject({
      id,
      groupId: 'g-pay1',
      status: 'pending',
      payments: { u1: 'pending', u2: 'pending', u3: 'pending' },
    });
    expect(markMemberPaid(db, 'g-pay1', ['u2'], id, live('g-pay1', members))).toBe('not_confirmed');
    expect(decideHold(db, id, venueKey, 'confirmed', 'Κωδικός 12')).toMatchObject({ status: 'confirmed' });
    const asMember = readHoldForMember(db, 'g-pay1', ['u2'], live('g-pay1', members));
    expect(asMember).toMatchObject({ status: 'confirmed', note: 'Κωδικός 12' });
    expect(JSON.stringify(asMember)).not.toMatch(/hostKey|venueKey|host_key|venue_key/);
    expect(markMemberPaid(db, 'g-pay1', ['stranger'], id, live('g-pay1', members))).toBe('forbidden');
    expect(markMemberPaid(db, 'g-pay1', ['u2'], id, live('g-pay1', members))).toMatchObject({
      payments: { u1: 'pending', u2: 'paid', u3: 'pending' },
    });
    expect(readHoldForMember(db, 'g-pay1', ['u3'], live('g-pay1', members))).toMatchObject({ payments: { u2: 'paid', u3: 'pending' } });
  });

  it('rejects payment against a replaced hold', () => {
    const db = openTicketHoldsDb(':memory:');
    const group = { groupId: 'g-repl', members: ['u1', 'u2'], hostId: 'u1' };
    const { id: first, venueKey } = createHold(db, card, HOST, new Date(), group);
    expect(decideHold(db, first, venueKey, 'confirmed', '')).toMatchObject({ status: 'confirmed' });
    expect(cancelHoldForGroup(db, 'g-repl', ['u1'], first)).toBe('ok');
    const { id: second, venueKey: v2 } = createHold(db, { ...card, seats: 2 }, HOST, new Date(), group);
    expect(decideHold(db, second, v2, 'confirmed', '')).toMatchObject({ status: 'confirmed' });
    expect(markMemberPaid(db, 'g-repl', ['u2'], first, live('g-repl', group.members))).toBe('mismatch');
    expect(markMemberPaid(db, 'g-repl', ['u2'], second, live('g-repl', group.members))).toMatchObject({
      id: second,
      payments: { u2: 'paid' },
    });
  });

  it('refuses hold access after the member leaves the live roster', () => {
    const db = openTicketHoldsDb(':memory:');
    rememberChatMembers('g-left', ['u1', 'u2']);
    const group = { groupId: 'g-left', members: ['u1', 'u2'], hostId: 'u1' };
    const { id, venueKey } = createHold(db, card, HOST, new Date(), group);
    expect(decideHold(db, id, venueKey, 'confirmed', '')).toMatchObject({ status: 'confirmed' });
    expect(removeRoomMember('g-left', 'u2', ['u2'])).toBe('ok');
    const liveNow = (uid: string) => uid === 'u1';
    expect(readHoldForMember(db, 'g-left', ['u2'], liveNow)).toBe('forbidden');
    expect(markMemberPaid(db, 'g-left', ['u2'], id, liveNow)).toBe('forbidden');
    expect(readHoldForMember(db, 'g-left', ['u1'], liveNow)).toMatchObject({ id });
  });

  it('links an unlinked hold with the host key, then takes group payments', () => {
    const db = openTicketHoldsDb(':memory:');
    const { id, venueKey } = createHold(db, card, HOST);
    expect(decideHold(db, id, venueKey, 'confirmed', '')).toMatchObject({ status: 'confirmed' });
    expect(hasActiveGroupHold(db, 'g-mig')).toBe(false);
    const linked = linkHoldToGroup(db, id, HOST, 'g-mig', ['u1', 'u2'], 'u1');
    expect(linked).toMatchObject({ id, groupId: 'g-mig', payments: { u1: 'pending', u2: 'pending' } });
    expect(markMemberPaid(db, 'g-mig', ['u1'], id, live('g-mig', ['u1', 'u2']))).toMatchObject({ payments: { u1: 'paid' } });
  });

  it('lets the host mark a still-unlinked confirmed hold paid with the host key', () => {
    const db = openTicketHoldsDb(':memory:');
    const { id, venueKey } = createHold(db, card, HOST);
    expect(decideHold(db, id, venueKey, 'confirmed', '')).toMatchObject({ status: 'confirmed' });
    expect(markPaidByHostKey(db, id, HOST, 'u1')).toMatchObject({ id });
  });

  it('cancels a confirmed hold so the venue no longer sees it as confirmed', () => {
    const db = openTicketHoldsDb(':memory:');
    const { id, venueKey } = createHold(db, card, HOST, new Date(), { groupId: 'g-cnc', members: ['u1', 'u2'], hostId: 'u1' });
    expect(decideHold(db, id, venueKey, 'confirmed', '')).toMatchObject({ status: 'confirmed' });
    expect(hasActiveGroupHold(db, 'g-cnc')).toBe(true);
    expect(cancelHoldForGroup(db, 'g-cnc', ['u2'], id)).toBe('forbidden');
    expect(cancelHoldForGroup(db, 'g-cnc', ['u1'], id)).toBe('ok');
    expect(hasActiveGroupHold(db, 'g-cnc')).toBe(false);
    expect(readHold(db, id, { venue: venueKey })).toMatchObject({ status: 'cancelled' });
    expect(readHoldForMember(db, 'g-cnc', ['u2'], live('g-cnc', ['u1', 'u2']))).toMatchObject({ status: 'cancelled' });
    expect(decideHold(db, id, venueKey, 'declined', '')).toBe('already_decided');
  });

  it('uses the current roster, not a departed seed member', () => {
    rememberChatMembers('g-now', ['u1', 'u2', 'u3']);
    expect(addRoomMember('g-now', 'u4', ['u1'])).toBe('ok');
    expect(removeRoomMember('g-now', 'u3', ['u3'])).toBe('ok');
    const db = openTicketHoldsDb(':memory:');
    const members = ['u1', 'u2', 'u4'];
    createHold(db, { ...card, seats: 3 }, HOST, new Date(), { groupId: 'g-now', members, hostId: 'u1' });
    const view = readHoldForMember(db, 'g-now', ['u1'], live('g-now', members));
    expect(view).toMatchObject({ seats: 3, payments: { u1: 'pending', u2: 'pending', u4: 'pending' } });
    if (typeof view === 'object' && view) expect('u3' in view.payments).toBe(false);
  });

  it('refuses to cancel a replacement hold when the displayed id is stale', () => {
    const db = openTicketHoldsDb(':memory:');
    const group = { groupId: 'g-stale', members: ['u1', 'u2'], hostId: 'u1' };
    const { id: first } = createHold(db, card, HOST, new Date('2026-12-01T10:00:00.000Z'), group);
    expect(cancelHoldForGroup(db, 'g-stale', ['u1'], first)).toBe('ok');
    const { id: second } = createHold(db, { ...card, seats: 2 }, HOST, new Date('2026-12-01T10:00:01.000Z'), group);
    expect(cancelHoldForGroup(db, 'g-stale', ['u1'], first)).toBe('mismatch');
    expect(hasActiveGroupHold(db, 'g-stale')).toBe(true);
    expect(readHold(db, second, { host: HOST })).toMatchObject({ status: 'pending' });
    expect(cancelHoldForGroup(db, 'g-stale', ['u1'], second)).toBe('ok');
    expect(hasActiveGroupHold(db, 'g-stale')).toBe(false);
  });
});
