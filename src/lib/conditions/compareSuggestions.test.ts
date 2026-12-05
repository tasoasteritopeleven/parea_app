import { describe, expect, it } from 'vitest';
import type { Event } from '../../types';
import { buildComparePickerSuggestions, getSearchableInPersonEvents } from './compareSuggestions';

const makeEvent = (overrides: Partial<Event>): Event => ({
  id: 'e_sug',
  title: 'Test Event',
  category: 'Social',
  description: '',
  date: '2026-12-18',
  time: '19:00',
  duration: '2 hours',
  locationArea: 'Κέντρο',
  exactLocation: 'Syntagma',
  lat: 37.9755,
  lng: 23.7348,
  imageUrl: '',
  isPaid: false,
  price: 0,
  maxParticipants: 20,
  currentParticipants: 6,
  organizerId: 'u1',
  safetyLevel: 'medium',
  minTrustTierAccess: '1_explorer',
  status: 'active',
  tags: [],
  ...overrides,
});

describe('compare picker suggestions', () => {
  it('groups same-slot overlaps and same-day combinable events cleanly without duplicating IDs', () => {
    const anchor = makeEvent({
      id: 'anchor',
      title: 'Morning Photo Walk',
      date: '2026-12-18',
      time: '10:00',
      duration: '2 hours',
    });
    const overlapSameSlot = makeEvent({
      id: 'overlap',
      title: 'SNFCC Yoga',
      date: '2026-12-18',
      time: '10:30',
      duration: '2 hours',
    });
    const afternoonCombo = makeEvent({
      id: 'combo',
      title: 'Board Games Afternoon',
      date: '2026-12-18',
      time: '15:00',
      duration: '2 hours',
    });
    const anotherDay = makeEvent({
      id: 'next_day',
      title: 'Jazz Night',
      date: '2026-12-19',
      time: '21:00',
      duration: '2 hours',
    });
    const onlineOnly = makeEvent({
      id: 'online',
      title: 'Online Book Club',
      locationArea: 'Online',
      lat: undefined,
      lng: undefined,
      tags: ['online'],
    });

    const searchable = getSearchableInPersonEvents(
      [anchor, overlapSameSlot, afternoonCombo, anotherDay, onlineOnly],
      new Date('2026-12-10T09:00:00').getTime(),
    );

    expect(searchable.some((e) => e.id === 'online')).toBe(false);

    const grouped = buildComparePickerSuggestions({
      searchableEvents: searchable,
      selectedEvents: [anchor],
      query: '',
      isAddMode: true,
    });

    expect(grouped.sameSlot.map((e) => e.id)).toEqual(['overlap']);
    expect(grouped.combinable.map((c) => c.event.id)).toEqual(['combo']);
    expect(grouped.others.map((e) => e.id)).toEqual(['next_day']);
    expect(grouped.flatOptions.map((e) => e.id)).not.toContain('anchor');
  });

  it('filters across titles and Greek neighborhoods accent-insensitively while excluding selected events', () => {
    const anchor = makeEvent({ id: 'anchor', title: 'Anchor Meetup', locationArea: 'Κέντρο' });
    const psyrri = makeEvent({ id: 'psyrri', title: 'Live Jazz', locationArea: 'Ψυρρή' });
    const kolonaki = makeEvent({ id: 'kolonaki', title: 'Wine Night', locationArea: 'Κολωνάκι' });

    const searchable = getSearchableInPersonEvents([anchor, psyrri, kolonaki]);
    const filtered = buildComparePickerSuggestions({
      searchableEvents: searchable,
      selectedEvents: [anchor],
      query: 'ψυρρη jazz',
      isAddMode: true,
    });

    expect(filtered.sameSlot).toEqual([]);
    expect(filtered.combinable).toEqual([]);
    expect(filtered.others.map((e) => e.id)).toEqual(['psyrri']);
  });
});
