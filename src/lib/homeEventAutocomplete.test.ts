import { describe, expect, it } from 'vitest';
import { suggestHomeEvents } from './homeEventAutocomplete';
import type { Event } from '../types';

function event(partial: Partial<Event> & Pick<Event, 'id' | 'title'>): Event {
  return {
    category: 'music',
    description: '',
    date: '2026-12-10',
    time: '21:00',
    duration: '2h',
    locationArea: 'Gazi, Athens',
    isPaid: false,
    price: 0,
    organizerId: 'o1',
    safetyLevel: 'low',
    minTrustTierAccess: '1_explorer',
    maxParticipants: 8,
    ...partial,
  };
}

describe('suggestHomeEvents', () => {
  const catalog = [
    event({ id: 'a', title: 'Release Athens', locationArea: 'Gazi, Athens' }),
    event({ id: 'b', title: 'Board games night', category: 'games', tags: ['επιτραπέζια'], locationArea: 'Thessaloniki' }),
    event({ id: 'c', title: 'Hike Hymettus', category: 'outdoors', locationArea: 'Υμηττός' }),
    event({ id: 'd', title: 'Cancelled gig', status: 'cancelled' }),
  ];

  it('ranks a title prefix above a looser tag or place match', () => {
    const hits = suggestHomeEvents(catalog, 'release', 'en');
    expect(hits.map((e) => e.id)).toEqual(['a']);
  });

  it('matches Greek place names and skips cancelled events', () => {
    expect(suggestHomeEvents(catalog, 'αθήνα', 'el').map((e) => e.id)).toEqual(['a']);
    expect(suggestHomeEvents(catalog, 'cancelled', 'en')).toEqual([]);
  });

  it('returns nothing for an empty query', () => {
    expect(suggestHomeEvents(catalog, '  ', 'el')).toEqual([]);
  });
});
