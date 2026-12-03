import { matchesEventQuery } from './categoryFilters';
import { locationMatchesQuery } from './eventDisplay';
import { foldSearchText } from './greekText';
import type { Language } from './i18n';
import type { Event } from '../types';

function isLive(event: Event): boolean {
  return event.status !== 'cancelled' && event.status !== 'archived';
}

/** Ranked event hits for the home greeting-widget search. */
export function suggestHomeEvents(
  events: readonly Event[],
  query: string,
  language: Language,
  limit = 8,
): Event[] {
  const q = foldSearchText(query);
  if (!q) return [];

  const scored: { event: Event; score: number }[] = [];
  for (const event of events) {
    if (!isLive(event)) continue;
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
