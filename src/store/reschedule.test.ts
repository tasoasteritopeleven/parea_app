import { beforeEach, describe, expect, it } from 'vitest';
import { useStore } from './index';
import { formatPlanWhen } from '../lib/dateLocale';

/**
 * «Μετάθεση εδώ» from «Πριν πας»: the event comes back on the new date, its
 * groups are asked again, and every member is told the date the way the rest
 * of the app writes dates («Δευ 7 Δεκ · 19:00»), never as 2026-12-07.
 */
describe('organizer reschedule', () => {
  beforeEach(() => {
    useStore.getState().enterDemoMode();
    useStore.getState().exitDemoMode();
    useStore.getState().enterDemoMode();
  });

  function seed() {
    const s = useStore.getState();
    const me = s.currentUser!.id;
    const other = s.users.find((u) => u.id !== me)!.id;
    const event = { ...s.events[0], id: 'e_resched_test', status: 'cancelled' as const };
    const group = {
      id: 'g_resched_test',
      eventId: event.id,
      members: [me, other],
      pendingMembers: [],
      targetSize: 2,
      status: 'cancelled' as const,
      discountUnlocked: false,
    };
    useStore.setState({ events: [...s.events, event], groups: [...s.groups, group] });
    return { me, other, eventId: event.id, groupId: group.id };
  }

  it('revives the event, keeps the date, and opens a date round for the group', () => {
    const { eventId, groupId } = seed();
    useStore.getState().rescheduleEvent(eventId, '2026-12-07', '19:00');
    const s = useStore.getState();
    const e = s.events.find((x) => x.id === eventId)!;
    expect(e).toMatchObject({ date: '2026-12-07', time: '19:00', status: 'active', scheduleOverride: true });
    const g = s.groups.find((x) => x.id === groupId)!;
    expect(g.status).toBe('pending');
    expect(g.dateAcceptedBy).toEqual([]);
  });

  it('tells every member the new date in the short app format', () => {
    const { eventId } = seed();
    useStore.getState().rescheduleEvent(eventId, '2026-12-07', '19:00');
    const notes = useStore.getState().notifications.filter((n) => n.eventId === eventId && n.type === 'conditions');
    expect(notes.length).toBe(2);
    // «Δευ 7 Δεκ · 19:00» (the year only when it is not this year).
    const el = formatPlanWhen('2026-12-07', '19:00', 'el');
    expect(el).toMatch(/^Δευ 7 Δεκ( 2026)? · 19:00$/);
    for (const n of notes) {
      expect(n.messageGr).toContain(el);
      expect(n.messageGr).not.toMatch(/2026-12-07/);
      expect(n.messageEn).toContain(formatPlanWhen('2026-12-07', '19:00', 'en'));
    }
  });

  it('confirms the group again once everyone accepts the new date', () => {
    const { me, other, eventId, groupId } = seed();
    useStore.getState().rescheduleEvent(eventId, '2026-12-07', '19:00');
    useStore.getState().acceptRescheduledDate(groupId);
    expect(useStore.getState().groups.find((x) => x.id === groupId)!.dateAcceptedBy).toEqual([me]);
    // The other member accepts on their own device; here we play their part.
    useStore.setState({ currentUser: useStore.getState().users.find((u) => u.id === other)! });
    useStore.getState().acceptRescheduledDate(groupId);
    const g = useStore.getState().groups.find((x) => x.id === groupId)!;
    expect(g.status).toBe('confirmed');
  });
});
