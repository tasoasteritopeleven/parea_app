import { parseISO } from 'date-fns';
import type { Event, Group } from '../types';

/**
 * Events the person went to: their group was for the event and the date has passed.
 * One source for the Profile count and the History page, so both say the same.
 */
export function attendedEvents(events: Event[], groups: Group[], userId: string, now: Date = new Date()): Event[] {
  const mine = new Set(groups.filter((g) => g.members.includes(userId)).map((g) => g.eventId));
  return events
    .filter((e) => {
      const d = parseISO(e.date);
      return mine.has(e.id) && !Number.isNaN(d.getTime()) && d < now;
    })
    .sort((a, b) => parseISO(b.date).getTime() - parseISO(a.date).getTime());
}
