import { matchesEventQuery } from './categoryFilters';
import { isEventPast, isLiveCatalogEvent, locationMatchesQuery } from './eventDisplay';
import { foldSearchText } from './greekText';
import type { Language } from './i18n';
import type { Event } from '../types';

export type SuggestHomeEventsOptions = {
  limit?: number;
  now?: Date;
  /** When false (Home’s default while searching), skip completed dates before ranking. */
  includePast?: boolean;
};

/** Live catalog row for the greeting-widget selection, or null if the id is gone. */
export function resolveHomeHeroEvent(
  events: readonly Event[],
  id: string | null | undefined,
): Event | null {
  if (!id) return null;
  return events.find((event) => event.id === id) ?? null;
}

/** Ranked event hits for the home greeting-widget search. */
export function suggestHomeEvents(
  events: readonly Event[],
  query: string,
  language: Language,
  options: SuggestHomeEventsOptions | number = {},
): Event[] {
  const opts: SuggestHomeEventsOptions = typeof options === 'number' ? { limit: options } : options;
  const limit = opts.limit ?? 8;
  const includePast = opts.includePast ?? false;
  const now = opts.now;
  const q = foldSearchText(query);
  if (!q) return [];

  const scored: { event: Event; score: number }[] = [];
  for (const event of events) {
    if (!isLiveCatalogEvent(event)) continue;
    if (!includePast && isEventPast(event, now)) continue;
    const title = foldSearchText(event.title);
    const titleHit = title.includes(q);
    const locHit = locationMatchesQuery(event.locationArea, query, language);
    const restHit = matchesEventQuery(event, query);
    if (!titleHit && !locHit && !restHit) continue;
    const score = title.startsWith(q) ? 3 : titleHit ? 2 : 1;
    scored.push({ event, score });
  }

  scored.sort((a, b) => b.score - a.score || a.event.title.localeCompare(b.event.title));
  return scored.slice(0, limit).map((row) => row.event);
}
