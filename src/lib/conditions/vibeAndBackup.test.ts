import { describe, expect, it } from 'vitest';
import type { Event, Group } from '../../types';
import { findBackupEvents, formatBackupSwitchPoll } from './backupPlan';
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

describe('Automatic Plan B Backup Switch', () => {
  it('ranks nearby same-day indoor events above far outdoor events and formats a 1-tap group switch poll', () => {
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

    const indoorNearby = makeEvent({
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
      allEvents: [outdoorAnchor, outdoorFar, indoorNearby],
      groups,
      limit: 2,
    });

    expect(backups).toHaveLength(2);
    expect(backups[0].event.id).toBe('e_in_near');
    expect(backups[0].setting).toBe('indoor');
    expect(backups[0].sameDay).toBe(true);

    const poll = formatBackupSwitchPoll({
      originalTitle: outdoorAnchor.title,
      backup: backups[0],
      trigger: 'weather',
      whenLabel: 'Κυρ 19:00',
      isGreek: true,
    });
    expect(poll.question).toContain('Επιτραπέζια σε ζεστό καφέ');
    expect(poll.options).toHaveLength(3);
  });
});
