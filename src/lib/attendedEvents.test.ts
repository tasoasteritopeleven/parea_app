import { describe, expect, it } from 'vitest';
import { attendedEvents } from './attendedEvents';
import type { Event, Group } from '../types';

const ev = (id: string, date: string) => ({ id, date }) as Event;
const grp = (eventId: string, members: string[]) => ({ id: `g-${eventId}`, eventId, members }) as Group;

describe('attendedEvents', () => {
  it('counts past events with the person in the group, rated or not', () => {
    const now = new Date('2026-11-20T10:00:00Z');
    const events = [ev('past', '2026-11-01'), ev('future', '2026-12-01'), ev('other', '2026-10-01')];
    const groups = [grp('past', ['u1']), grp('future', ['u1']), grp('other', ['u2'])];
    expect(attendedEvents(events, groups, 'u1', now).map((e) => e.id)).toEqual(['past']);
  });
});
