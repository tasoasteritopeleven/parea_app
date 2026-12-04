import { describe, expect, it } from 'vitest';
import type { Event } from '../../types';
import { buildDayComboPlan, findCombinableEvents } from './comboPlanner';

const makeEvent = (overrides: Partial<Event>): Event => ({
  id: 'e_base',
  title: 'Base Event',
  category: 'Social',
  description: 'Event description',
  date: '2026-12-12',
  time: '10:00',
  duration: '2h',
  locationArea: 'Κέντρο',
  exactLocation: 'Syntagma',
  lat: 37.9755,
  lng: 23.7348,
  imageUrl: '',
  isPaid: false,
  price: 0,
  maxParticipants: 20,
  currentParticipants: 5,
  organizerId: 'u1',
  safetyLevel: 'medium',
  minTrustTierAccess: '1_explorer',
  status: 'active',
  tags: [],
  ...overrides,
});

describe('Day Combo Planner engine', () => {
  it('calculates comfortable same-day transition, spare gap, gear change hint, and unified packing list', () => {
    const hike = makeEvent({
      id: 'hike',
      title: 'Πεζοπορία Υμηττός',
      category: 'Hiking',
      date: '2026-12-12',
      time: '09:00',
      duration: '3h',
      lat: 37.961,
      lng: 23.816,
      tags: ['hiking', 'outdoor'],
      isPaid: false,
      price: 0,
    });
    const cinema = makeEvent({
      id: 'cinema',
      title: 'Summer Cinema: Cine Thisio',
      category: 'Cinema',
      date: '2026-12-12',
      time: '15:00',
      duration: '2h',
      lat: 37.974,
      lng: 23.722,
      tags: ['cinema'],
      isPaid: true,
      price: 9,
    });

    // Pass out of chronological order to verify sorting
    const plan = buildDayComboPlan(
      [
        { event: cinema, forecast: null },
        { event: hike, forecast: null },
      ],
      [{ minutes: 25, km: 11.2, mode: 'drive', source: 'typical_traffic', trafficFactor: 1.15 }],
    );

    expect(plan.stops.map((s) => s.event.id)).toEqual(['hike', 'cinema']);
    expect(plan.overallStatus).toBe('comfortable');
    expect(plan.sameDayAll).toBe(true);
    expect(plan.combinedCostEur).toBe(9);
    expect(plan.legs).toHaveLength(1);
    expect(plan.legs[0].gapMinutes).toBe(180);
    expect(plan.legs[0].leaveEarlyMinutes).toBe(0);
    expect(plan.legs[0].spareMinutes).toBe(145); // 180 - 25 transit - 10 buffer
    expect(plan.legs[0].gearChangeHint).not.toBeNull();
    expect(plan.legs[0].directionsHref).toContain('google.com/maps/dir');
    expect(plan.combinedGear.some((g) => g.id === 'hiking_boots')).toBe(true);
  });

  it('computes exact leave-early minutes when transition is tight', () => {
    const a = makeEvent({
      id: 'a',
      title: 'Morning Yoga',
      category: 'Wellness',
      date: '2026-12-12',
      time: '10:00',
      duration: '2h', // ends 12:00
      lat: 37.94,
      lng: 23.69,
    });
    const b = makeEvent({
      id: 'b',
      title: 'Wine Tasting',
      category: 'Food & Drink',
      date: '2026-12-12',
      time: '12:20', // 20m gap
      duration: '2h',
      lat: 38.03,
      lng: 23.81,
    });

    const plan = buildDayComboPlan(
      [
        { event: a, forecast: null },
        { event: b, forecast: null },
      ],
      [{ minutes: 28, km: 16, mode: 'drive', source: 'typical_traffic', trafficFactor: 1.2 }],
    );

    expect(plan.overallStatus).toBe('tight');
    expect(plan.legs[0].gapMinutes).toBe(20);
    // Needs 28m travel + 10m buffer = 38m, so must leave 18m early (at 11:42)
    expect(plan.legs[0].leaveEarlyMinutes).toBe(18);
    expect(plan.legs[0].leaveFirstAt?.getHours()).toBe(11);
    expect(plan.legs[0].leaveFirstAt?.getMinutes()).toBe(42);
  });

  it('flags overlap cleanly and discovers non-overlapping same-day combinable events', () => {
    const morning = makeEvent({ id: 'm', date: '2026-12-12', time: '09:00', duration: '2h' });
    const clash = makeEvent({ id: 'c', date: '2026-12-12', time: '10:30', duration: '2h' });
    const evening = makeEvent({ id: 'e', date: '2026-12-12', time: '18:00', duration: '2h' });
    const nextDay = makeEvent({ id: 'n', date: '2026-12-13', time: '18:00', duration: '2h' });

    const overlapPlan = buildDayComboPlan([
      { event: morning, forecast: null },
      { event: clash, forecast: null },
    ]);
    expect(overlapPlan.overallStatus).toBe('overlap');
    expect(overlapPlan.legs[0].overlapMinutes).toBe(30);

    const combinable = findCombinableEvents(morning, [morning, clash, evening, nextDay], new Set(['m']));
    expect(combinable.map((x) => x.event.id)).toEqual(['e']);
    expect(combinable[0].direction).toBe('after');
    expect(combinable[0].gapMinutes).toBe(420);
  });
});
