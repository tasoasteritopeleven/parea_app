import { describe, expect, it } from 'vitest';
import {
  MINI_OUTING_CITY_RADIUS_KM,
  MINI_OUTING_DEFAULT_RADIUS_KM,
  dayFromNow,
  distanceKmToOuting,
  isShortMiniOuting,
  matchesNearby,
  matchesWhen,
  outingHasStarted,
  parseDurationHours,
  lockedMiniOutingFixtureIds,
  placeForArea,
  preserveLockedFixtureDates,
  publicMiniOutingPin,
  rankMiniOutings,
  withFreshMiniOutingDates,
} from './miniOutings';

const origin = { lat: 37.9755, lng: 23.7348, label: 'Syntagma', source: 'gps' as const };
const now = new Date('2026-11-21T11:30:00');

const coffee = {
  id: 'mo1',
  kind: 'mini_outing' as const,
  duration: '1h',
  date: '2026-11-28',
  time: '11:00',
  lat: 37.9655,
  lng: 23.7243,
  locationArea: 'Koukaki, Athens',
  status: undefined,
};
const run = {
  id: 'mo2',
  kind: 'mini_outing' as const,
  duration: '1h',
  date: '2026-11-22',
  time: '09:00',
  lat: 37.9716,
  lng: 23.7363,
  locationArea: 'Zappeio, Athens',
  status: undefined,
};
const farDrink = {
  id: 'mo3',
  kind: 'mini_outing' as const,
  duration: '1h 30m',
  date: '2026-11-21',
  time: '20:00',
  lat: 40.6401,
  lng: 22.9444,
  locationArea: 'Thessaloniki',
  status: undefined,
};

describe('mini outing last-minute filters', () => {
  it('treats coffee / walk / run / a drink as short', () => {
    expect(parseDurationHours('1h 30m')).toBe(1.5);
    expect(isShortMiniOuting(coffee)).toBe(true);
    expect(isShortMiniOuting({ kind: 'event', duration: '1h' })).toBe(false);
    expect(isShortMiniOuting({ kind: 'mini_outing', duration: '4h' })).toBe(false);
  });

  it('soon is the next 48 hours, not next week', () => {
    expect(matchesWhen(run, 'soon', now)).toBe(true);
    expect(matchesWhen(coffee, 'soon', now)).toBe(false);
    expect(matchesWhen(coffee, 'week', now)).toBe(true);
    expect(matchesWhen(farDrink, 'today', now)).toBe(true);
  });

  it('nearby is walking distance from the map pin', () => {
    expect(distanceKmToOuting(run, origin)!).toBeLessThan(MINI_OUTING_DEFAULT_RADIUS_KM);
    expect(matchesNearby(run, origin, 5)).toBe(true);
    expect(matchesNearby(farDrink, origin, 5)).toBe(false);
    expect(matchesNearby(farDrink, origin, 50)).toBe(false);
  });

  it('asks for a map pin before listing anything', () => {
    expect(
      rankMiniOutings([coffee, run, farDrink], {
        origin: null,
        when: 'soon',
        radiusKm: 5,
        now,
      }),
    ).toEqual([]);
  });

  it('default ranking is soon and nearby, soonest first', () => {
    const ranked = rankMiniOutings([coffee, run, farDrink], {
      origin,
      when: 'soon',
      radiusKm: 5,
      now,
    });
    expect(ranked.map((row) => row.event.id)).toEqual(['mo2']);
    const week = rankMiniOutings([coffee, run, farDrink], {
      origin,
      when: 'week',
      radiusKm: 5,
      now,
    });
    expect(week.map((row) => row.event.id)).toEqual(['mo2', 'mo1']);
  });

  it('resolves Pangrati without matching the whole city', () => {
    expect(placeForArea('Pangrati, Athens')?.en).toBe('Pangrati');
    expect(placeForArea('Παγκράτι')?.lat).toBeCloseTo(37.9675);
    expect(placeForArea('Athens')?.en).toBe('Athens');
  });

  it('folds Greek case and accents, and does not pin a different island', () => {
    expect(placeForArea('ΚΥΨΕΛΗ')?.en).toBe('Kypseli');
    expect(placeForArea('κυψελη')?.en).toBe('Kypseli');
    expect(placeForArea('Παγκράτι, Αθήνα')?.en).toBe('Pangrati');
    expect(placeForArea('Πλάκα, Αττική')?.en).toBe('Plaka');
    expect(placeForArea('Plaka, Milos')).toBeUndefined();
    expect(placeForArea('Plaka, Athens')?.en).toBe('Plaka');
  });

  it('never publishes a GPS search fix as the outing pin', () => {
    const gps = { lat: 37.99, lng: 23.71, label: 'Η θέση σου', source: 'gps' as const };
    expect(publicMiniOutingPin('Η θέση σου', gps)).toBeNull();
    expect(publicMiniOutingPin('Pangrati, Athens', gps)?.lat).toBeCloseTo(37.9675);
    expect(publicMiniOutingPin('Παγκράτι, Αθήνα', gps)?.lat).toBeCloseTo(37.9675);
    expect(publicMiniOutingPin('Κουκάκι', origin)?.lat).toBeCloseTo(37.9655);
  });

  it('keeps pin-less outings only at the city radius', () => {
    const lost = { ...coffee, id: 'mo-lost', lat: undefined, lng: undefined, locationArea: 'Unknown alley' };
    expect(
      rankMiniOutings([lost], { origin, when: 'week', radiusKm: 5, now }).map((row) => row.event.id),
    ).toEqual([]);
    expect(
      rankMiniOutings([lost], { origin, when: 'week', radiusKm: MINI_OUTING_CITY_RADIUS_KM, now }).map((row) => row.event.id),
    ).toEqual(['mo-lost']);
  });

  it('closes join at the start while the card can still be visible', () => {
    expect(outingHasStarted(farDrink, now)).toBe(false);
    expect(outingHasStarted(farDrink, new Date('2026-11-21T20:01:00'))).toBe(true);
    expect(matchesWhen(farDrink, 'soon', new Date('2026-11-21T20:10:00'))).toBe(true);
  });

  it('rolls demo mini-outing dates forward on reload', () => {
    const later = new Date('2026-12-10T12:00:00');
    const refreshed = withFreshMiniOutingDates([{ id: 'mo1', date: '2026-11-28', time: '11:00' }], later);
    expect(refreshed[0].date).toBe(dayFromNow(6, later));
    expect(refreshed[0].time).toBe('11:00');
  });

  it('keeps booked or waitlisted fixture dates instead of rolling them', () => {
    const later = new Date('2026-12-10T12:00:00');
    const locked = lockedMiniOutingFixtureIds(
      [{ id: 'g-mo4', eventId: 'mo4', members: ['u2', 'u1'] }],
      [{ id: 'g-mo4', eventId: 'mo4', members: ['u2'] }],
    );
    expect(locked.has('mo4')).toBe(true);
    const booked = withFreshMiniOutingDates([{ id: 'mo4', date: '2026-11-22', time: '17:00' }], later, locked);
    expect(booked[0].date).toBe('2026-11-22');
    const waitlisted = lockedMiniOutingFixtureIds(
      [{ id: 'g-mo1', eventId: 'mo1', members: ['u2', 'u3'], waitlist: ['u1'] }],
      [{ id: 'g-mo1', eventId: 'mo1', members: ['u2', 'u3'] }],
    );
    expect(waitlisted.has('mo1')).toBe(true);
  });

  it('keeps a booked Nakamas Night on the date they joined', () => {
    const later = new Date('2026-12-10T12:00:00');
    const locked = lockedMiniOutingFixtureIds(
      [{ id: 'g-nn1', eventId: 'nn1', members: ['u2', 'u1'] }],
      [{ id: 'g-nn1', eventId: 'nn1', members: ['u2'] }],
    );
    expect(locked.has('nn1')).toBe(true);
    const booked = withFreshMiniOutingDates([{ id: 'nn1', date: '2026-12-08', time: '20:30' }], later, locked);
    expect(booked[0].date).toBe('2026-12-08');
    expect(booked[0].time).toBe('20:30');
    const afterSeason = preserveLockedFixtureDates(
      [{ id: 'nn1', date: dayFromNow(7, later), time: '20:30' }],
      [{ id: 'nn1', date: '2026-12-08', time: '20:30' }],
      locked,
    );
    expect(afterSeason[0].date).toBe('2026-12-08');
  });

  it('does not freeze a seed night when a seed member leaves without a replacement', () => {
    const later = new Date('2026-12-10T12:00:00');
    const locked = lockedMiniOutingFixtureIds(
      [{ id: 'g-nn1', eventId: 'nn1', members: ['u2'] }],
      [{ id: 'g-nn1', eventId: 'nn1', members: ['u2', 'u1'] }],
    );
    expect(locked.has('nn1')).toBe(false);
    const rolled = withFreshMiniOutingDates([{ id: 'nn1', date: '2026-12-08', time: '20:30' }], later, locked);
    expect(rolled[0].date).toBe(dayFromNow(7, later));
  });

  it('keeps a server-moved booked outing instead of the old local slot', () => {
    const locked = lockedMiniOutingFixtureIds(
      [{ id: 'g-mo4', eventId: 'mo4', members: ['u2', 'u1'] }],
      [{ id: 'g-mo4', eventId: 'mo4', members: ['u2'] }],
    );
    const kept = preserveLockedFixtureDates(
      [{ id: 'mo4', date: '2026-12-07', time: '11:00', scheduleOverride: true }],
      [{ id: 'mo4', date: '2026-11-22', time: '17:00' }],
      locked,
    );
    expect(kept[0].date).toBe('2026-12-07');
    expect(kept[0].time).toBe('11:00');
  });
});
