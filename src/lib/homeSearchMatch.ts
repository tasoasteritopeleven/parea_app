import { matchesEventQuery } from './categoryFilters';
import { locationMatchesQuery } from './eventDisplay';
import { foldSearchText } from './greekText';
import type { Language } from './i18n';
import type { Event } from '../types';

/**
 * One Home search matcher for the feed, stories, and greeting autocomplete.
 * Title, description, tags, category, and localized place names all count.
 */
export function matchesHomeSearchQuery(
  event: Event,
  query: string,
  language: Language,
): boolean {
  if (!foldSearchText(query)) return true;
  return matchesEventQuery(event, query) || locationMatchesQuery(event.locationArea, query, language);
}
