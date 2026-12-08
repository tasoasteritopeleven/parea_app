import { describe, expect, it } from 'vitest';
import type { Event, Group, User } from '../../types';
import { buildEventChecklist, formatGroupChecklistChatMessage } from './checklist';
import {
  getEventCarpoolOffers,
  removeMyCarpoolOffer,
  summarizeCarpool,
  toggleCarpoolSeat,
  upsertMyCarpoolOffer,
} from './carpool';
import { assessVenueParking, compareTransportModes, pickNonCarAlternative } from './transport';

const makeEvent = (overrides: Partial<Event>): Event => ({
  id: 'e_pt',
  title: 'Test Event',
  category: 'Social',
  description: '',
  date: '2026-12-15',
  time: '20:00',
  duration: '2h',
  locationArea: 'Θησείο',
  exactLocation: 'Cine Thisio',
  lat: 37.974,
  lng: 23.722,
  imageUrl: '',
  isPaid: true,
  price: 10,
  maxParticipants: 20,
  currentParticipants: 6,
  organizerId: 'u1',
  safetyLevel: 'medium',
  minTrustTierAccess: '1_explorer',
  status: 'active',
  tags: [],
  ...overrides,
});

describe('Pre-Event Checklist & Group Split', () => {
  it('generates personal and shareable group items for picnic & formats chat split', () => {
    const picnic = makeEvent({
      title: 'Πικνίκ στο Πάρκο',
      category: 'Social',
      tags: ['picnic', 'outdoor'],
      isPaid: false,
      price: 0,
    });
    const items = buildEventChecklist(picnic, 'outdoor', null);
    expect(items.some((i) => i.id === 'blanket' && i.scope === 'group')).toBe(true);
    expect(items.some((i) => i.id === 'snacks' && i.scope === 'group')).toBe(true);

    const msg = formatGroupChecklistChatMessage({
      eventTitle: picnic.title,
      items,
      claimedByMeIds: ['blanket'],
      myName: 'Νίκος',
      isGreek: true,
    });
    expect(msg.body).toContain('✓ Κουβέρτα / ψάθα — φέρνω εγώ (Νίκος)');
    expect(msg.body).toContain('○');
    expect(msg.pollOptions.length).toBeGreaterThanOrEqual(2);
  });

  it('infers photography & walking gear (never athletic/ski gear) for Photography Walk with "skill" and "super" in description', () => {
    const photoWalk = makeEvent({
      title: 'Photography Walk: Hidden Athens',
      category: 'Art',
      description: 'Discover hidden alleys in Athens. All skill levels welcome, super friendly vibe!',
      tags: ['photography', 'walk'],
      isPaid: false,
      price: 0,
    });
    const items = buildEventChecklist(photoWalk, 'outdoor', null);
    const ids = items.map((i) => i.id);
    expect(ids).toContain('camera');
    expect(ids).toContain('walk_shoes');
    expect(ids).not.toContain('sport_gear');
    expect(ids).not.toContain('sport_wear');
  });
});

describe('Transport Mode & Parking Comparison', () => {
  it('classifies central Athens / Kolonaki as hard parking and SNF / Parnitha as easy parking', () => {
    const central = makeEvent({ locationArea: 'Κολωνάκι', exactLocation: 'Πλατεία Κολωνακίου' });
    const snf = makeEvent({ locationArea: 'ΣΝΦ', exactLocation: 'ΚΠΙΣΝ' });
    const parnitha = makeEvent({ locationArea: 'Πάρνηθα', title: 'Πεζοπορία Πάρνηθα', category: 'Hiking' });

    const pCentral = assessVenueParking(central, new Date('2026-12-15T20:00:00'));
    const pSnf = assessVenueParking(snf, new Date('2026-12-15T18:00:00'));
    const pParnitha = assessVenueParking(parnitha, new Date('2026-12-15T09:00:00'));

    expect(pCentral.difficulty).toBe('hard');
    expect(pCentral.extraMinutes).toBeGreaterThanOrEqual(10);
    expect(pSnf.difficulty).toBe('easy');
    expect(pParnitha.difficulty).toBe('easy');
    expect(pParnitha.extraMinutes).toBeLessThanOrEqual(3);
  });

  it('recommends transit for central hard-parking venues, walk for close ones, and drive+carpool for remote hikes', () => {
    const central = makeEvent({ locationArea: 'Κολωνάκι', exactLocation: 'Kolonaki Sq' });
    const cmpTransit = compareTransportModes({
      event: central,
      origin: { lat: 38.01, lng: 23.75 },
      travel: { minutes: 20, km: 5.2, mode: 'drive', source: 'typical_traffic', trafficFactor: 1.3 },
      start: new Date('2026-12-15T20:00:00'),
    });
    expect(cmpTransit.recommendedMode).toBe('transit');
    expect(pickNonCarAlternative(cmpTransit)?.mode).toBe('transit');

    const close = makeEvent({ locationArea: 'Κέντρο' });
    const cmpWalk = compareTransportModes({
      event: close,
      origin: { lat: 37.975, lng: 23.726 },
      travel: { minutes: 10, km: 0.9, mode: 'walk', source: 'estimate', trafficFactor: 1.0 },
      start: new Date('2026-12-15T18:00:00'),
    });
    expect(cmpWalk.recommendedMode).toBe('walk');
    expect(pickNonCarAlternative(cmpWalk)?.mode).toBe('walk');

    const hike = makeEvent({ locationArea: 'Πάρνηθα', title: 'Πεζοπορία Πάρνηθα', category: 'Hiking' });
    const cmpDrive = compareTransportModes({
      event: hike,
      origin: { lat: 37.98, lng: 23.73 },
      travel: { minutes: 35, km: 26, mode: 'drive', source: 'typical_traffic', trafficFactor: 1.1 },
      start: new Date('2026-12-15T09:00:00'),
    });
    expect(cmpDrive.recommendedMode).toBe('drive');
    expect(cmpDrive.carpoolSuggested).toBe(true);
    expect(cmpDrive.options.find((o) => o.mode === 'transit')?.available).toBe(false);
  });

  it('tracks group carpool offers, seat claiming, and self-offer creation/removal', () => {
    localStorage.clear();
    const hike = makeEvent({
      id: 'e_carpool_test',
      locationArea: 'Πάρνηθα',
      title: 'Πεζοπορία Πάρνηθα',
      category: 'Hiking',
    });
    const users = [
      { id: 'u2', name: 'Νίκος Κ.', city: 'Athens' } as User,
      { id: 'u1', name: 'Ελένη', city: 'Athens' } as User,
    ];
    const groups = [
      {
        id: 'g1',
        eventId: hike.id,
        members: ['u1', 'u2'],
        pendingMembers: [],
        targetSize: 4,
        status: 'confirmed',
        discountUnlocked: false,
      } as Group,
    ];

    // Seeded driver from real group member on outdoor hike
    const initial = getEventCarpoolOffers({ event: hike, groups, users, selfUserId: 'u1' });
    expect(initial).toHaveLength(1);
    expect(initial[0].driverId).toBe('u2');
    expect(summarizeCarpool(initial).totalFreeSeats).toBe(3);

    // Reserve a seat in teammate's car
    const claimed = toggleCarpoolSeat({ eventId: hike.id, offer: initial[0], riderId: 'u1' });
    expect(claimed.reserved).toBe(true);
    const afterClaim = getEventCarpoolOffers({ event: hike, groups, users, selfUserId: 'u1' });
    expect(summarizeCarpool(afterClaim).totalFreeSeats).toBe(2);

    // Declare my own car with 2 seats from Pangrati
    upsertMyCarpoolOffer({
      eventId: hike.id,
      driverId: 'u1',
      driverName: 'Ελένη',
      seatsTotal: 2,
      pickupArea: 'Παγκράτι',
    });
    const withMine = getEventCarpoolOffers({ event: hike, groups, users, selfUserId: 'u1' });
    expect(withMine.some((o) => o.driverId === 'u1' && o.pickupArea === 'Παγκράτι')).toBe(true);
    expect(summarizeCarpool(withMine).totalFreeSeats).toBe(4);

    // Withdraw my car
    removeMyCarpoolOffer(hike.id, 'u1');
    const afterRemove = getEventCarpoolOffers({ event: hike, groups, users, selfUserId: 'u1' });
    expect(afterRemove.some((o) => o.driverId === 'u1')).toBe(false);
  });
});

