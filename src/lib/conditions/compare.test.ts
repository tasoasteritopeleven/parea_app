import { describe, expect, it } from 'vitest';
import type { Event } from '../../types';
import { rainAdjustedLeaveBy } from './advice';
import { buildEventComparison, eventsOverlap, inferEventPrepProfile } from './compare';
import { leaveBy } from './traffic';
import { hourKey, type Forecast, type WeatherHour } from './weather';

const makeEvent = (overrides: Partial<Event>): Event => ({
  id: 'e_test',
  title: 'Test Event',
  category: 'Social',
  description: 'A friendly gathering',
  date: '2026-12-10',
  time: '18:00',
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

describe('event comparison engine', () => {
  it('detects overlapping event windows accurately', () => {
    const a = makeEvent({ id: 'a', date: '2026-12-10', time: '10:00', duration: '3 hours' });
    const b = makeEvent({ id: 'b', date: '2026-12-10', time: '11:30', duration: '2 hours' });
    const c = makeEvent({ id: 'c', date: '2026-12-10', time: '15:00', duration: '2 hours' });
    expect(eventsOverlap(a, b)).toBe(true);
    expect(eventsOverlap(a, c)).toBe(false);
  });

  it('infers specialized hiking gear, moderate yoga/picnic gear, and light social prep', () => {
    const hike = makeEvent({ title: 'Πεζοπορία Πάρνηθα', category: 'Hiking', tags: ['hiking', 'outdoor'] });
    const yoga = makeEvent({ title: 'Sunset Yoga', category: 'Wellness', tags: ['yoga'] });
    const picnic = makeEvent({ title: 'Πικνίκ στο πάρκο', category: 'Social', tags: ['picnic'] });
    const board = makeEvent({ title: 'Board Games Night', category: 'Board games', tags: ['indoor'] });

    const hikePrep = inferEventPrepProfile(hike, 'outdoor', null);
    const yogaPrep = inferEventPrepProfile(yoga, 'outdoor', null);
    const picnicPrep = inferEventPrepProfile(picnic, 'outdoor', null);
    const boardPrep = inferEventPrepProfile(board, 'indoor', null);

    expect(hikePrep.effort).toBe('specialized');
    expect(hikePrep.items.some((i) => i.id === 'hiking_boots')).toBe(true);
    expect(yogaPrep.effort).toBe('moderate');
    expect(yogaPrep.items.some((i) => i.id === 'mat')).toBe(true);
    expect(picnicPrep.effort).toBe('moderate');
    expect(picnicPrep.items.some((i) => i.id === 'snacks')).toBe(true);
    expect(boardPrep.effort).toBe('light');
    expect(boardPrep.easeScore).toBeGreaterThan(hikePrep.easeScore);
  });

  it('re-ranks events cleanly when switching user priority', () => {
    const hike = makeEvent({
      id: 'hike',
      title: 'Πεζοπορία Πάρνηθα',
      category: 'Hiking',
      tags: ['hiking', 'outdoor'],
      isPaid: false,
      price: 0,
    });
    const comedy = makeEvent({
      id: 'comedy',
      title: 'Stand-Up Comedy',
      category: 'Stand-up',
      tags: ['indoor', 'comedy'],
      isPaid: true,
      price: 20,
    });

    const byPrep = buildEventComparison(
      [
        { event: hike, forecast: null, travel: { minutes: 45, km: 28, mode: 'drive', source: 'estimate', trafficFactor: 1.2 }, groups: [] },
        { event: comedy, forecast: null, travel: { minutes: 12, km: 3.1, mode: 'drive', source: 'estimate', trafficFactor: 1.0 }, groups: [] },
      ],
      'prep',
    );
    expect(byPrep.winnerId).toBe('comedy');
    expect(byPrep.schedule.hasOverlap).toBe(true);

    const byCost = buildEventComparison(
      [
        { event: hike, forecast: null, travel: null, groups: [] },
        { event: comedy, forecast: null, travel: null, groups: [] },
      ],
      'cost',
    );
    expect(byCost.winnerId).toBe('hike');
  });

  it('uses rain-adjusted leave-by for a dry start that turns wet later', () => {
    const start = new Date(2026, 11, 10, 18, 0);
    const later = new Date(2026, 11, 10, 19, 0);
    const dryStart: WeatherHour = {
      time: hourKey(start),
      tempC: 17,
      feelsC: 17,
      rainChance: 8,
      rainMm: 0,
      code: 1,
      windKmh: 8,
      isDay: false,
    };
    const wetLater: WeatherHour = {
      time: hourKey(later),
      tempC: 14,
      feelsC: 13,
      rainChance: 88,
      rainMm: 3,
      code: 63,
      windKmh: 18,
      isDay: false,
    };
    const forecast: Forecast = {
      lat: 37.9755,
      lng: 23.7348,
      fetchedAt: start.getTime(),
      current: dryStart,
      hours: [dryStart, wetLater],
      days: [],
    };
    const travel = { minutes: 30, km: 12, mode: 'drive' as const, source: 'estimate' as const, trafficFactor: 1 };
    const out = buildEventComparison([
      { event: makeEvent({ id: 'wet-later', duration: '2 hours' }), forecast, travel, groups: [] },
    ]);
    expect(out.items[0].hour?.rainChance).toBe(88);
    expect(out.items[0].leaveAt?.getTime()).toBe(rainAdjustedLeaveBy(start, travel, wetLater).getTime());
    expect(out.items[0].leaveAt?.getTime()).toBe(leaveBy(start, 35).getTime());
  });
});
