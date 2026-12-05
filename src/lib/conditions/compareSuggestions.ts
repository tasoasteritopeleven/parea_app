import { getEventDateRange } from '../eventCalendarExport';
import { isLiveCatalogEvent } from '../eventDisplay';
import type { Event } from '../../types';
import { findCombinableEvents, type CombinableEventCandidate } from './comboPlanner';
import { findSameSlotEvents } from './compare';
import { eventSetting } from './setting';

export interface ComparePickerSuggestions {
  sameSlot: Event[];
  combinable: CombinableEventCandidate[];
  others: Event[];
  flatOptions: Event[];
}

export const normalizeForEventSearch = (value: string): string =>
  value
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .trim();

/** Returns all in-person events sorted live-first, upcoming-first, then chronologically. */
export function getSearchableInPersonEvents(allEvents: Event[], nowMs = Date.now()): Event[] {
  return allEvents
    .filter((e) => eventSetting(e) !== 'online')
    .sort((a, b) => {
      const aLive = isLiveCatalogEvent(a) ? 0 : 1;
      const bLive = isLiveCatalogEvent(b) ? 0 : 1;
      if (aLive !== bLive) return aLive - bLive;
      const at = getEventDateRange(a)?.start.getTime() ?? Number.MAX_SAFE_INTEGER;
      const bt = getEventDateRange(b)?.start.getTime() ?? Number.MAX_SAFE_INTEGER;
      const aUpcoming = at >= nowMs ? 0 : 1;
      const bUpcoming = bt >= nowMs ? 0 : 1;
      if (aUpcoming !== bUpcoming) return aUpcoming - bUpcoming;
      return at - bt;
    });
}

/**
 * Builds grouped dropdown suggestions when adding another event to compare or combine:
 * 1) Same day / overlapping time slot events (`Συμπίπτουν ίδια μέρα / ώρα`)
 * 2) Same-day non-overlapping combinable events (`Συνδυάζονται την ίδια μέρα`)
 * 3) Remaining catalog events (or filtered live search matches)
 */
export function buildComparePickerSuggestions(opts: {
  searchableEvents: Event[];
  selectedEvents: Event[];
  query: string;
  isAddMode: boolean;
  nowMs?: number;
}): ComparePickerSuggestions {
  const { searchableEvents, selectedEvents, query, isAddMode } = opts;
  const selectedIds = new Set(selectedEvents.map((e) => e.id));
  const q = normalizeForEventSearch(query);

  const sameSlot =
    isAddMode && selectedEvents.length > 0 && !q
      ? findSameSlotEvents(selectedEvents[0], searchableEvents, selectedIds).slice(0, 3)
      : [];

  const combinable =
    isAddMode && selectedEvents.length > 0 && !q
      ? findCombinableEvents(
          selectedEvents[0],
          searchableEvents,
          new Set([...selectedIds, ...sameSlot.map((e) => e.id)]),
        ).slice(0, 3)
      : [];

  const hiddenIds = new Set([
    ...sameSlot.map((e) => e.id),
    ...combinable.map((c) => c.event.id),
  ]);

  const pool = isAddMode
    ? searchableEvents.filter((e) => !selectedIds.has(e.id) && !hiddenIds.has(e.id))
    : searchableEvents;

  let others: Event[];
  if (!q) {
    others = pool.slice(0, 6);
  } else {
    const terms = q.split(/\s+/).filter(Boolean);
    others = pool
      .filter((e) => {
        const haystack = normalizeForEventSearch(
          [e.title, e.locationArea, e.exactLocation, e.category, ...(e.tags ?? [])].filter(Boolean).join(' '),
        );
        return terms.every((term) => haystack.includes(term));
      })
      .slice(0, 8);
  }

  return {
    sameSlot,
    combinable,
    others,
    flatOptions: [...sameSlot, ...combinable.map((c) => c.event), ...others],
  };
}
