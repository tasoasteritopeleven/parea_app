import { describe, expect, it } from 'vitest';
import type { Event, Group } from '../../types';
import {
  detectPlanBTrigger,
  findBackupEvents,
  formatBackupSwitchPoll,
  formatPlanBComparisonPoll,
  selectPlanBCompareEvents,
} from './backupPlan';
import { inferEventVibeEnergy, matchUserVibeProfile } from './vibeFit';

const makeEvent = (overrides: Partial<Event>): Event => ({
  id: 'e_vb',
  title: 'Test Event',
  category: 'Social',
  description: '',
  date: '2026-12-15',
  time: '20:00',
  duration: '2h',
  locationArea: 'Κέντρο',
  exactLocation: '',
  lat: 37.975,
  lng: 23.735,
  imageUrl: '',
  isPaid: false,
  price: 0,
  maxParticipants: 16,
  currentParticipants: 4,
  organizerId: 'u1',
  safetyLevel: 'medium',
  minTrustTierAccess: '1_explorer',
  status: 'active',
  tags: [],
  ...overrides,
});

describe('Vibe & Energy Fit', () => {
  it('distinguishes chill small-group conversation from high-energy large events and physical hikes', () => {
    const coffee = makeEvent({
      title: 'Χαλαρός καφές & επιτραπέζια',
      category: 'Social',
      maxParticipants: 6,
      tags: ['coffee', 'boardgames'],
    });
    const concert = makeEvent({
      title: 'Live Rock Concert & DJ Party',
      category: 'Music',
      maxParticipants: 80,
      tags: ['concert', 'nightlife'],
    });
    const hike = makeEvent({
      title: 'Πεζοπορία στην Πάρνηθα',
      category: 'Hiking',
      maxParticipants: 12,
      tags: ['hiking', 'mountain'],
    });

    const vCoffee = inferEventVibeEnergy(coffee);
    const vConcert = inferEventVibeEnergy(concert);
    const vHike = inferEventVibeEnergy(hike);

    expect(vCoffee.socialLevel).toBe(1);
    expect(vCoffee.physicalLevel).toBe(1);
    expect(vCoffee.soloFit).toBe('ideal');

    expect(vConcert.socialLevel).toBe(3);
    expect(vConcert.soloFit).toBe('better_with_group');

    expect(vHike.physicalLevel).toBe(3);
    expect(vHike.soloFit).toBe('ideal');

    // Personal vibe profile fit
    const chillUser = { pace: 1 as const, noise: 1 as const, talk: 2 as const, budget: 1 as const, lang: 'el' as const, answeredAt: '2026-01-01' };
    expect(matchUserVibeProfile(vCoffee, chillUser)?.fit).toBe('great');
    expect(matchUserVibeProfile(vConcert, chillUser)?.fit).toBe('stretch');
  });
});

describe('Automatic Plan B Backup Switch & Auto-Compare', () => {
  it('detects cancelled and outdoor-rain triggers while ignoring dry outdoor or indoor-rain events', () => {
    const outdoor = makeEvent({ id: 'e_o', status: 'active' });
    const cancelled = makeEvent({ id: 'e_c', status: 'cancelled' });
    const rainyHour = {
      time: '2026-12-20T18:00',
      tempC: 14,
      feelsC: 13,
      rainChance: 80,
      rainMm: 3.2,
      windKmh: 18,
      code: 63,
      isDay: true,
    };
    const dryHour = {
      time: '2026-12-20T18:00',
      tempC: 21,
      feelsC: 21,
      rainChance: 10,
      rainMm: 0,
      windKmh: 8,
      code: 1,
      isDay: true,
    };

    expect(detectPlanBTrigger({ event: cancelled, setting: 'indoor', hour: dryHour })).toBe('cancelled');
    expect(detectPlanBTrigger({ event: outdoor, setting: 'outdoor', hour: rainyHour })).toBe('weather');
    expect(detectPlanBTrigger({ event: outdoor, setting: 'indoor', hour: rainyHour })).toBeNull();
    expect(detectPlanBTrigger({ event: outdoor, setting: 'outdoor', hour: dryHour })).toBeNull();
  });

  it('ranks same-day/same-time indoor nearby events first and formats both single and multi-option Plan B polls', () => {
    const outdoorAnchor = makeEvent({
      id: 'e_out',
      title: 'Υπαίθριο Πικνίκ Θησείο',
      date: '2026-12-20',
      time: '18:00',
      locationArea: 'Θησείο',
      lat: 37.974,
      lng: 23.722,
      tags: ['outdoor', 'picnic'],
    });

    const indoorSameSlot = makeEvent({
      id: 'e_in_near',
      title: 'Επιτραπέζια σε ζεστό καφέ',
      category: 'Board Games',
      date: '2026-12-20',
      time: '19:00',
      locationArea: 'Θησείο',
      exactLocation: 'Indoor Boardgame Cafe',
      lat: 37.975,
      lng: 23.724,
      tags: ['indoor', 'boardgames'],
    });

    const indoorSameDayLater = makeEvent({
      id: 'e_in_late',
      title: 'Jazz Βραδιά στο Γκάζι',
      category: 'Music',
      date: '2026-12-20',
      time: '22:30',
      locationArea: 'Γκάζι',
      exactLocation: 'Indoor Jazz Club',
      lat: 37.978,
      lng: 23.714,
      tags: ['indoor', 'jazz'],
    });

    const outdoorFar = makeEvent({
      id: 'e_out_far',
      title: 'Πεζοπορία Πάρνηθα',
      category: 'Hiking',
      date: '2026-12-25',
      time: '09:00',
      locationArea: 'Πάρνηθα',
      lat: 38.17,
      lng: 23.72,
      tags: ['outdoor', 'hiking'],
    });

    const groups: Group[] = [];
    const backups = findBackupEvents({
      anchor: outdoorAnchor,
      allEvents: [outdoorAnchor, outdoorFar, indoorSameDayLater, indoorSameSlot],
      groups,
      limit: 3,
    });

    expect(backups).toHaveLength(3);
    expect(backups[0].event.id).toBe('e_in_near');
    expect(backups[0].setting).toBe('indoor');
    expect(backups[0].sameDay).toBe(true);
    expect(backups[0].sameTimeSlot).toBe(true);
    expect(backups[0].reasonEl).toContain('ίδια μέρα & ώρα');

    // Weather compare keeps original + up to 3 backups; cancelled compare focuses on live backups
    const weatherList = selectPlanBCompareEvents(outdoorAnchor, backups, 'weather');
    expect(weatherList[0].id).toBe('e_out');
    expect(weatherList).toHaveLength(4);

    const cancelledList = selectPlanBCompareEvents(outdoorAnchor, backups, 'cancelled');
    expect(cancelledList.some((e) => e.id === 'e_out')).toBe(false);
    expect(cancelledList).toHaveLength(3);

    const singlePoll = formatBackupSwitchPoll({
      originalTitle: outdoorAnchor.title,
      backup: backups[0],
      trigger: 'weather',
      whenLabel: 'Κυρ 19:00',
      isGreek: true,
    });
    expect(singlePoll.question).toContain('Επιτραπέζια σε ζεστό καφέ');
    expect(singlePoll.options).toHaveLength(3);

    const multiPoll = formatPlanBComparisonPoll({
      originalTitle: outdoorAnchor.title,
      backups: backups.slice(0, 2),
      trigger: 'weather',
      rainChance: 80,
      formatWhen: (ev) => `${ev.date} ${ev.time}`,
      isGreek: true,
    });
    expect(multiPoll.question).toContain('Αλλαγή πλάνου');
    expect(multiPoll.body).toContain('Βροχή (80%)');
    expect(multiPoll.options).toHaveLength(3); // 2 alternatives + stick with original
    expect(multiPoll.options[2]).toContain('Μένουμε στο αρχικό πλάνο');

    const cancelledPoll = formatPlanBComparisonPoll({
      originalTitle: outdoorAnchor.title,
      backups: backups.slice(0, 2),
      trigger: 'cancelled',
      formatWhen: (ev) => `${ev.date} ${ev.time}`,
      isGreek: true,
    });
    expect(cancelledPoll.options[2]).toContain('Αναβολή για άλλη μέρα');
  });
});

