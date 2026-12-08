import type { Event } from '../../types';
import { getEventDateRange } from '../eventCalendarExport';
import { haversineKm } from '../haversine';
import { isLiveCatalogEvent } from '../eventDisplay';
import { prefersSlot } from './reschedule';
import { eventSetting } from './setting';

const BUFFER_MS = 60 * 60_000;
/** «The same time»: starting within two hours of this event, on the same day. */
const SAME_TIME_MS = 2 * 60 * 60_000;

type Range = { start: Date; end: Date };

function overlaps(a: Range, b: Range): boolean {
  return a.start.getTime() - BUFFER_MS < b.end.getTime() && b.start.getTime() - BUFFER_MS < a.end.getTime();
}

export type RelatedMode = 'normal' | 'at_risk' | 'cancelled';

export interface RelatedOptions {
  /** Times the person is already taken (their other plans). */
  busy?: Range[];
  /** When the person said they are free (Settings, onboarding). Empty: no filter. */
  freeTime?: string[];
  mode?: RelatedMode;
  now?: Date;
  limit?: number;
}

export interface RelatedResult {
  /** Only when the event is cancelled or likely to be: what else is on that same day and time. */
  sameTime: Event[];
  /** Other days and times, within the person's free time, never clashing with this event or their plans. */
  other: Event[];
}

function score(event: Event, e: Event, now: Date, start: Date): number {
  const tags = new Set((event.tags ?? []).map((t) => t.toLowerCase()));
  let s = 0;
  if (e.category === event.category) s += 3;
  s += Math.min(3, (e.tags ?? []).filter((t) => tags.has(t.toLowerCase())).length);
  if (typeof e.lat === 'number' && typeof e.lng === 'number' && typeof event.lat === 'number' && typeof event.lng === 'number') {
    const km = haversineKm(event.lat, event.lng, e.lat, e.lng);
    if (km <= 5) s += 2;
    else if (km <= 15) s += 1;
  }
  if (start.getTime() - now.getTime() < 14 * 86_400_000) s += 1;
  return s;
}

/**
 * Suggestions at the foot of an event page.
 * - Normal: events that do not compete with this one (never the same time),
 *   on the days and hours the person said they are free.
 * - Cancelled, or likely rained off: first what else is on at the same day and
 *   time, as a replacement (indoors first when it is the rain), then the rest
 *   as above.
 * Nothing ever overlaps the person's other plans.
 */
export function relatedForEvent(event: Event, events: Event[], opts: RelatedOptions = {}): RelatedResult {
  const now = opts.now ?? new Date();
  const limit = opts.limit ?? 8;
  const mode = opts.mode ?? (isLiveCatalogEvent(event) ? 'normal' : 'cancelled');
  const busy = opts.busy ?? [];
  const free = opts.freeTime ?? [];
  const here = getEventDateRange(event);
  const sameTime: { e: Event; s: number; t: number }[] = [];
  const other: { e: Event; s: number; t: number }[] = [];

  for (const e of events) {
    if (e.id === event.id || !isLiveCatalogEvent(e)) continue;
    const range = getEventDateRange(e);
    if (!range || range.start <= now) continue;
    if (busy.some((b) => overlaps(b, range))) continue;
    const s = score(event, e, now, range.start);
    const atSameTime =
      here !== null &&
      range.start.toDateString() === here.start.toDateString() &&
      Math.abs(range.start.getTime() - here.start.getTime()) <= SAME_TIME_MS;

    if (mode !== 'normal' && atSameTime) {
      // When it is the rain, a roof matters more than anything else.
      const roof = mode === 'at_risk' && eventSetting(e) === 'indoor' ? 10 : 0;
      if (mode === 'at_risk' && eventSetting(e) === 'outdoor') continue;
      sameTime.push({ e, s: s + roof, t: range.start.getTime() });
      continue;
    }
    if (here && overlaps(here, range)) continue;
    if (free.length > 0 && prefersSlot(free, range.start) === false) continue;
    other.push({ e, s, t: range.start.getTime() });
  }

  const rank = (list: { e: Event; s: number; t: number }[]) => list.sort((a, b) => b.s - a.s || a.t - b.t).map((x) => x.e);
  const first = rank(sameTime).slice(0, Math.min(4, limit));
  return { sameTime: first, other: rank(other).slice(0, limit) };
}

/** Flat list (both groups in order), kept for callers that need one row. */
export function relatedEvents(event: Event, events: Event[], busy: Range[] = [], now = new Date(), limit = 8, rainy = false): Event[] {
  const r = relatedForEvent(event, events, { busy, now, limit, mode: !isLiveCatalogEvent(event) ? 'cancelled' : rainy ? 'at_risk' : 'normal' });
  return [...r.sameTime, ...r.other].slice(0, limit);
}
