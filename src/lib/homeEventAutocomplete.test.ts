import { describe, expect, it } from 'vitest';
import { eventOccursAt } from './eventDisplay';
import { resolveHomeHeroEvent, suggestHomeEvents } from './homeEventAutocomplete';
import { suggestSlots } from './conditions/reschedule';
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

  it('hides location-only past hits until includePast is on', () => {
    const now = new Date('2026-12-03T12:00:00');
    const past = event({
      id: 'old-tavros',
      title: 'Warehouse vinyl night',
      description: 'Late set in an old plant.',
      tags: ['vinyl'],
      date: '2025-11-01',
      time: '21:00',
      locationArea: 'Tavros, Athens',
    });
    const upcoming = event({
      id: 'soon-tavros',
      title: 'Warehouse later',
      date: '2026-12-20',
      time: '21:00',
      locationArea: 'Tavros, Athens',
    });
    expect(suggestHomeEvents([past, upcoming], 'Ταύρος', 'el', { now }).map((e) => e.id)).toEqual([
      'soon-tavros',
    ]);
    expect(
      suggestHomeEvents([past, upcoming], 'Ταύρος', 'el', { now, includePast: true }).map((e) => e.id),
    ).toEqual(['soon-tavros', 'old-tavros']);
  });

  it('excludes past events before ranking unless the past toggle is on', () => {
    const now = new Date('2026-12-03T12:00:00');
    const past = event({ id: 'old', title: 'Release yesterday', date: '2026-12-01', time: '10:00' });
    const upcoming = event({ id: 'soon', title: 'Release later', date: '2026-12-20', time: '21:00' });
    const fillers = Array.from({ length: 8 }, (_, i) =>
      event({ id: `old-${i}`, title: `Release filler ${i}`, date: '2026-11-01', time: '18:00' }),
    );
    expect(
      suggestHomeEvents([past, ...fillers, upcoming], 'release', 'en', { now }).map((e) => e.id),
    ).toEqual(['soon']);
    expect(
      suggestHomeEvents([past, upcoming], 'release', 'en', { now, includePast: true }).map((e) => e.id),
    ).toEqual(['soon', 'old']);
  });

  it('resolves the selected Home event from the live catalog', () => {
    const friday = event({ id: 'e1', title: 'Gig', date: '2026-12-04', time: '21:00' });
    const sunday = { ...friday, date: '2026-12-06', time: '21:00' };
    expect(resolveHomeHeroEvent([friday], 'e1')?.date).toBe('2026-12-04');
    expect(resolveHomeHeroEvent([sunday], 'e1')).toMatchObject({ date: '2026-12-06', time: '21:00' });
    expect(resolveHomeHeroEvent([sunday], 'gone')).toBeNull();

    const now = new Date('2026-12-01T12:00:00');
    const slotInput = (start: Date) => ({
      start,
      durationHours: 2,
      setting: 'indoor' as const,
      forecast: null,
      people: [] as (string[] | undefined)[],
      busy: [],
      now,
    });
    const staleStarts = suggestSlots(slotInput(eventOccursAt(friday))).map((s) => s.start.toISOString());
    const liveStarts = suggestSlots(slotInput(eventOccursAt(sunday))).map((s) => s.start.toISOString());
    expect(staleStarts).toContain(eventOccursAt(sunday).toISOString());
    expect(liveStarts).not.toContain(eventOccursAt(sunday).toISOString());
    expect(liveStarts).not.toContain(eventOccursAt(friday).toISOString());
  });
});
