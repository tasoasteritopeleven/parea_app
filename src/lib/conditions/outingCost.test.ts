import { describe, expect, it } from 'vitest';
import type { Event, Group, User } from '../../types';
import { buildEventComparison } from './compare';
import { buildDayComboPlan } from './comboPlanner';
import { estimateOutingCost, formatEuroRange } from './outingCost';

const makeEvent = (overrides: Partial<Event>): Event => ({
  id: 'ev_cost_test',
  title: 'Test Event',
  category: 'Social',
  description: 'A friendly meetup in Athens',
  date: '2026-12-10',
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

describe('realistic outing cost estimation', () => {
  it('distinguishes free café meetups from truly free hospitalities (free pizza / included meals)', () => {
    const boardGames = makeEvent({
      id: 'board',
      title: 'Board Games Night @ Kafeneo',
      category: 'Board games',
      description: 'Bring friends for board games at a cozy café.',
      isPaid: false,
      price: 0,
    });
    const freePizzaMeetup = makeEvent({
      id: 'tech',
      title: 'Tech Meetup: AI & Web Dev Athens',
      category: 'Networking',
      description: 'Short lightning talks. Free pizza and networking after!',
      isPaid: false,
      price: 0,
    });
    const cooking = makeEvent({
      id: 'cook',
      title: 'Cooking Class: Traditional Greek Meze',
      category: 'Workshop',
      description: 'Cook meze dishes with a chef and eat your creations together!',
      isPaid: true,
      price: 45,
    });

    const boardCost = estimateOutingCost({ event: boardGames });
    const pizzaCost = estimateOutingCost({ event: freePizzaMeetup });
    const cookingCost = estimateOutingCost({ event: cooking });

    expect(boardCost.venueSpend.min).toBeGreaterThanOrEqual(4);
    expect(boardCost.totalMid).toBeGreaterThan(pizzaCost.totalMid);

    expect(pizzaCost.venueSpend.included).toBe(true);
    expect(pizzaCost.venueSpend.max).toBe(0);

    expect(cookingCost.venueSpend.included).toBe(true);
    expect(cookingCost.venueSpend.max).toBe(0);
    expect(cookingCost.totalMin).toBe(47); // €45 ticket + €2 transit
  });

  it('makes Comparison Cost priority reflect real spend rather than low entry ticket alone', () => {
    const streetFood = makeEvent({
      id: 'street_food',
      title: 'Athens Street Food Festival 2026',
      category: 'Food',
      description: 'Dozens of street food stalls and craft drinks.',
      locationArea: 'Γκάζι',
      isPaid: true,
      price: 3,
      tags: ['street food'],
    });
    const parkYoga = makeEvent({
      id: 'yoga',
      title: 'SNFCC Spring Sunset Yoga',
      category: 'Wellness',
      description: 'Open-air yoga on the lawn. Bring your own mat.',
      locationArea: 'Καλλιθέα (ΚΠΙΣΝ)',
      isPaid: false,
      price: 0,
      tags: ['yoga', 'outdoor'],
    });

    const comparison = buildEventComparison(
      [
        { event: streetFood, forecast: null, travel: null, groups: [] },
        { event: parkYoga, forecast: null, travel: null, groups: [] },
      ],
      'cost',
    );

    const sfMetrics = comparison.items.find((i) => i.event.id === 'street_food')!;
    const yogaMetrics = comparison.items.find((i) => i.event.id === 'yoga')!;

    expect(sfMetrics.outingCost.totalMid).toBeGreaterThan(15);
    expect(yogaMetrics.outingCost.totalMid).toBeLessThan(8);
    expect(comparison.best.cost.has('yoga')).toBe(true);
    expect(comparison.winnerId).toBe('yoga');
  });

  it('prices driving + central hard parking higher than shared carpooling or walking', () => {
    const hike = makeEvent({
      id: 'hike',
      title: 'Πεζοπορία Πάρνηθα',
      category: 'Hiking',
      locationArea: 'Πάρνηθα',
      exactLocation: 'Καταφύγιο Μπάφι',
      lat: 38.1704,
      lng: 23.7276,
    });
    const centralBar = makeEvent({
      id: 'central',
      title: 'Live Jazz Night',
      category: 'Music',
      locationArea: 'Κολωνάκι',
      exactLocation: 'Kolonaki Square',
      time: '21:00',
      isPaid: true,
      price: 15,
    });

    const users: User[] = [
      {
        id: 'u_driver',
        name: 'Νίκος Π.',
        ageRange: '25-34',
        city: 'Athens',
        interests: ['Hiking'],
        trustTier: '2_confirmed',
        reliabilityScore: 95,
        badges: [],
        emailVerified: true,
        phoneVerified: true,
        paymentVerified: true,
        idVerified: true,
        isOrganizer: false,
      },
    ];
    const groups: Group[] = [
      {
        id: 'g_hike',
        eventId: 'hike',
        hostId: 'u_driver',
        members: ['u_driver', 'u_me'],
        pendingMembers: [],
        targetSize: 4,
        status: 'confirmed',
        discountUnlocked: false,
      },
    ];

    const hikeSoloDrive = estimateOutingCost({
      event: hike,
      travel: { minutes: 42, km: 28, mode: 'drive', source: 'estimate', trafficFactor: 1.1 },
      modeOverride: 'drive',
    });
    const hikeCarpool = estimateOutingCost({
      event: hike,
      travel: { minutes: 42, km: 28, mode: 'drive', source: 'estimate', trafficFactor: 1.1 },
      groups,
      users,
      selfUserId: 'u_me',
      modeOverride: 'carpool',
    });

    expect(hikeCarpool.commute.max).toBeLessThan(hikeSoloDrive.commute.max);

    const centralDrive = estimateOutingCost({
      event: centralBar,
      travel: { minutes: 18, km: 5, mode: 'drive', source: 'estimate', trafficFactor: 1.2 },
      start: new Date('2026-12-10T21:00:00'),
      modeOverride: 'drive',
    });
    const centralWalk = estimateOutingCost({
      event: centralBar,
      travel: { minutes: 12, km: 1.0, mode: 'walk', source: 'estimate', trafficFactor: 1.0 },
      modeOverride: 'walk',
    });

    expect(centralDrive.parkingFeePossible).toBe(true);
    expect(centralWalk.commute.max).toBe(0);
    expect(centralDrive.totalMax).toBeGreaterThan(centralWalk.totalMax);
  });

  it('respects includeOptionalVenueSpend toggle and builds clean combo totals', () => {
    const cinema = makeEvent({
      id: 'cine',
      title: 'Cine Thisio Open Air',
      category: 'Cinema',
      locationArea: 'Θησείο',
      date: '2026-12-12',
      time: '20:30',
      duration: '2 hours',
      isPaid: true,
      price: 9,
    });
    const morningWalk = makeEvent({
      id: 'walk',
      title: 'Morning Photo Walk',
      category: 'Photography',
      locationArea: 'Πλάκα',
      date: '2026-12-12',
      time: '11:00',
      duration: '2 hours',
      isPaid: false,
      price: 0,
    });

    const withExtras = estimateOutingCost({ event: cinema, includeOptionalVenueSpend: true });
    const withoutExtras = estimateOutingCost({ event: cinema, includeOptionalVenueSpend: false });
    expect(withExtras.totalMax).toBeGreaterThan(withoutExtras.totalMax);
    expect(withoutExtras.venueSpend.max).toBe(0);

    const combo = buildDayComboPlan([
      { event: morningWalk, forecast: null },
      { event: cinema, forecast: null },
    ]);
    expect(combo.combinedCostEur).toBe(9);
    expect(combo.estimatedTotalMinEur).toBeGreaterThan(9);
    expect(formatEuroRange(0, 0, true)).toBe('Δωρεάν');
    expect(formatEuroRange(12, 18, false)).toBe('~€12–18');
  });
});
