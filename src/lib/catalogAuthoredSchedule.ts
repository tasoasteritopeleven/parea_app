import { authoredEvents } from '../data/mockEvents';
import { authoredCalendarPlanEvents } from '../data/mockCalendarPlan';
import { refreshLiveCatalogDates } from './demoCatalogDates';

export const CATALOG_AUTHORED_SCHEDULE = new Map(
  [...authoredEvents, ...authoredCalendarPlanEvents].map((event) => [
    event.id,
    { date: event.date, time: event.time },
  ]),
);

/** Overlay today's demo schedule onto known catalog ids; user-created extras keep their dates. */
export function withFreshCatalogDates<T extends { id: string; date: string; time?: string }>(
  events: T[],
  now?: Date,
): T[] {
  return refreshLiveCatalogDates(events, CATALOG_AUTHORED_SCHEDULE, now);
}

/** Keep an organizer-chosen date when rolling demo overlays would restore the seed. */
export function preserveScheduleOverrides<T extends { id: string; date: string; time?: string; scheduleOverride?: boolean }>(
  events: T[],
  prior: T[],
): T[] {
  const priorById = new Map(prior.map((event) => [event.id, event]));
  return events.map((event) => {
    const saved = priorById.get(event.id);
    if (!saved?.scheduleOverride) return event;
    // The server already kept an override — a later edit on another device wins.
    if (event.scheduleOverride) return event;
    return { ...event, date: saved.date, time: saved.time, scheduleOverride: true };
  });
}
