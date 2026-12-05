import { describe, expect, it } from 'vitest';
import { groupsAfterReschedule, reopenGroupsForMovedEvents, withDateAcceptance, withoutMemberVote } from './dateAcceptance';

describe('date acceptance', () => {
  it('confirms when every remaining member has accepted', () => {
    const pending = {
      members: ['a', 'b'],
      dateAcceptedBy: ['a', 'b'],
      status: 'pending',
      dateReconfirm: true,
    };
    expect(withDateAcceptance(pending).status).toBe('confirmed');
    expect(withDateAcceptance({ ...pending, members: ['a', 'b', 'c'] }).status).toBe('pending');
  });

  it('does not confirm a forming group that has not filled', () => {
    const forming = {
      members: ['host'],
      dateAcceptedBy: ['host'],
      status: 'pending',
      targetSize: 4,
    };
    expect(withDateAcceptance(forming).status).toBe('pending');
    expect(withDateAcceptance({ ...forming, members: ['host', 'a', 'b', 'c'], dateAcceptedBy: ['host', 'a', 'b', 'c'] }).status).toBe(
      'confirmed',
    );
  });

  it('reopens confirmed groups when a catalog override brings a new slot', () => {
    const groups = reopenGroupsForMovedEvents(
      [{ eventId: 'e1', status: 'confirmed' }],
      [{ id: 'e1', date: '2026-12-05', time: '20:00' }],
      [{ id: 'e1', date: '2026-12-07', time: '19:00', scheduleOverride: true }],
    );
    expect(groups[0]).toMatchObject({ status: 'pending', dateAcceptedBy: [], dateReconfirm: true });
  });

  it('starts a date round for forming groups on catalog hydration', () => {
    const groups = reopenGroupsForMovedEvents(
      [{ eventId: 'e1', status: 'pending' }],
      [{ id: 'e1', date: '2026-12-05', time: '20:00' }],
      [{ id: 'e1', date: '2026-12-07', time: '19:00', scheduleOverride: true }],
    );
    expect(groups[0]).toEqual({ eventId: 'e1', status: 'pending', dateAcceptedBy: [] });
  });

  it('clears prior acceptances when the event moves again', () => {
    const next = groupsAfterReschedule(
      [
        { eventId: 'e1', status: 'pending', dateAcceptedBy: ['ana'] },
        { eventId: 'e1', status: 'cancelled', dateAcceptedBy: ['ana'] },
      ],
      'e1',
    );
    expect(next).toEqual([
      { eventId: 'e1', status: 'pending', dateAcceptedBy: [] },
      { eventId: 'e1', status: 'pending', dateAcceptedBy: [], dateReconfirm: true },
    ]);
  });

  it('drops a leaver’s vote so they can accept again', () => {
    expect(withoutMemberVote({ dateAcceptedBy: ['ana', 'ben'] }, 'ben')).toEqual({ dateAcceptedBy: ['ana'] });
  });

  it('leaves groups alone when the override date did not change', () => {
    const groups = reopenGroupsForMovedEvents(
      [{ eventId: 'e1', status: 'pending', dateAcceptedBy: ['a'] }],
      [{ id: 'e1', date: '2026-12-07', time: '19:00', scheduleOverride: true }],
      [{ id: 'e1', date: '2026-12-07', time: '19:00', scheduleOverride: true }],
    );
    expect(groups[0]).toMatchObject({ status: 'pending', dateAcceptedBy: ['a'] });
  });
});
