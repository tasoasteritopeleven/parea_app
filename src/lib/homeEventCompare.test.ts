import { describe, expect, it } from 'vitest';
import type { Event, Group } from '../types';
import { mockEvents } from '../data/mockEvents';
import type { Forecast, WeatherHour } from './conditions/weather';
import { hourKey } from './conditions/weather';
import {
  betterCellIndexes,
  buildHomeEventCompare,
  categoryPrepNote,
  HOME_COMPARE_ORIGIN,
  pinHeroEventId,
  resolvePinnedHeroEvents,
  unpinHeroEventId,
} from './homeEventCompare';

function hour(time: string, over: Partial<WeatherHour> = {}): WeatherHour {
  return { time, tempC: 18, feelsC: 18, rainChance: 8, rainMm: 0, code: 1, windKmh: 10, isDay: true, ...over };
}

function forecastFor(start: Date, over: Partial<WeatherHour> = {}): Forecast {
  const key = hourKey(start);
  const hours = [hour(key, over)];
  return { lat: 37.98, lng: 23.73, fetchedAt: start.getTime(), current: hours[0], hours, days: [] };
}

function eventAt(
  id: string,
  over: Partial<Event> & Pick<Event, 'title' | 'category' | 'lat' | 'lng' | 'maxParticipants'>,
): Event {
  const base = mockEvents[0];
  return {
    ...base,
    tags: over.tags ?? [],
    description: over.description ?? `${over.title} in Athens.`,
    id,
    date: '2026-12-06',
    time: '19:00',
    duration: '2h',
    ...over,
  };
}

describe('pinHeroEventId', () => {
  it('selects one event, then add pins up to three without duplicates', () => {
    expect(pinHeroEventId([], 'e1', 'select')).toEqual(['e1']);
    expect(pinHeroEventId(['e1'], 'e2', 'select')).toEqual(['e2']);
    expect(pinHeroEventId(['e1', 'e2'], 'e3', 'select')).toEqual(['e1', 'e2']);
    expect(pinHeroEventId(['e1'], 'e2', 'add')).toEqual(['e1', 'e2']);
    expect(pinHeroEventId(['e1', 'e2'], 'e1', 'add')).toEqual(['e1', 'e2']);
    expect(pinHeroEventId(['e1', 'e2', 'e3'], 'e4', 'add')).toEqual(['e1', 'e2', 'e3']);
  });

  it('unpin drops to one, then to none', () => {
    expect(unpinHeroEventId(['e1', 'e2'], 'e2')).toEqual(['e1']);
    expect(unpinHeroEventId(['e1'], 'e1')).toEqual([]);
  });

  it('resolves pinned ids from the catalog in pin order', () => {
    const a = eventAt('a', { title: 'A', category: 'Wellness', lat: 37.94, lng: 23.68, maxParticipants: 30 });
    const b = eventAt('b', { title: 'B', category: 'Stand-up', lat: 37.97, lng: 23.72, maxParticipants: 8 });
    expect(resolvePinnedHeroEvents([b, a], ['a', 'missing', 'b']).map((row) => row.id)).toEqual(['a', 'b']);
  });
});

describe('betterCellIndexes', () => {
  it('highlights unique shorter ranks and stays neutral on ties or missing ranks', () => {
    expect(betterCellIndexes([{ el: '10', en: '10', rank: 10 }, { el: '25', en: '25', rank: 25 }])).toEqual([0]);
    expect(betterCellIndexes([{ el: '10', en: '10', rank: 10 }, { el: '10', en: '10', rank: 10 }])).toEqual([]);
    expect(betterCellIndexes([{ el: '10', en: '10', rank: 10 }, { el: '—', en: '—' }])).toEqual([]);
    expect(betterCellIndexes([{ el: '8', en: '8', rank: 8 }, { el: '8', en: '8', rank: 8 }, { el: '20', en: '20', rank: 20 }])).toEqual([
      0, 1,
    ]);
  });
});

describe('categoryPrepNote', () => {
  it('surfaces existing hiking / escape gear and does not invent picnic or gym kits', () => {
    const hike = eventAt('hike', { title: 'Πάρνηθα', category: 'Hiking', lat: 38.16, lng: 23.72, maxParticipants: 12 });
    const escape = eventAt('esc', {
      title: 'Hydra',
      category: 'Nearby escapes',
      lat: 37.33,
      lng: 23.47,
      maxParticipants: 8,
    });
    const yoga = eventAt('yoga', { title: 'Sunset yoga', category: 'Wellness', lat: 37.94, lng: 23.68, maxParticipants: 30 });
    expect(categoryPrepNote(hike)?.en).toMatch(/Hiking boots/);
    expect(categoryPrepNote(escape)?.en).toMatch(/Overnight stay/);
    expect(categoryPrepNote(yoga)).toBeNull();
  });
});

describe('buildHomeEventCompare', () => {
  const now = new Date(2026, 11, 6, 16, 0);
  const near = eventAt('near', {
    title: 'SNFCC yoga',
    category: 'Wellness',
    tags: ['outdoor', 'yoga'],
    lat: 37.94,
    lng: 23.6877,
    maxParticipants: 30,
  });
  const far = eventAt('far', {
    title: 'Parnitha hike',
    category: 'Hiking',
    lat: 38.155,
    lng: 23.717,
    maxParticipants: 8,
  });
  const indoor = eventAt('in', {
    title: 'Stand-up night',
    category: 'Stand-up',
    exactLocation: 'Bios, Pireos 84',
    locationArea: 'Kerameikos, Athens',
    lat: 37.978,
    lng: 23.714,
    maxParticipants: 40,
  });

  const groups: Group[] = [
    {
      id: 'g1',
      eventId: 'near',
      members: ['u1'],
      pendingMembers: [],
      targetSize: 4,
      status: 'confirmed',
      discountUnlocked: false,
    },
    {
      id: 'g2',
      eventId: 'far',
      members: ['u1', 'u2', 'u3', 'u4', 'u5', 'u6'],
      pendingMembers: [],
      targetSize: 6,
      status: 'confirmed',
      discountUnlocked: false,
    },
  ];

  it('compares two same-time events and highlights shorter commute, lighter traffic, more seats', () => {
    const start = new Date(2026, 11, 6, 19, 0);
    const table = buildHomeEventCompare([near, far], {
      now,
      origin: HOME_COMPARE_ORIGIN,
      groups,
      forecasts: [forecastFor(start, { rainChance: 8, code: 1 }), forecastFor(start, { rainChance: 40, code: 61 })],
    });

    expect(table.columns.map((col) => col.eventId)).toEqual(['near', 'far']);
    const byId = Object.fromEntries(table.rows.map((row) => [row.id, row]));

    expect(byId.commute.betterIndexes).toEqual([0]);
    expect(byId.commute.cells[0].rank).toBeLessThan(byId.commute.cells[1].rank ?? 999);

    expect(byId.seats.betterIndexes).toEqual([0]);
    expect(byId.seats.cells[0].el).toContain('θέσεις');
    expect(byId.seats.cells[1].el).toContain('θέσεις');

    expect(byId.rain.betterIndexes).toEqual([0]);
    expect(byId.rain.cells[0].el).toBe('8%');
    expect(byId.rain.cells[1].el).toBe('40%');

    expect(byId.weather.betterIndexes).toEqual([0]);
    expect(byId.prep.betterIndexes).toEqual([]);
    expect(byId.prep.cells[1].el).toMatch(/μποτάκια/);
    expect(byId.setting.betterIndexes).toEqual([]);
    expect(byId.leave.cells[0].el).toMatch(/έγκαιρα|οριακά/);
    expect(byId.leave.betterIndexes.length).toBeGreaterThan(0);
  });

  it('stays neutral when commute and rain match, and labels indoor vs outdoor', () => {
    const twin = eventAt('twin', {
      title: 'Same lawn yoga',
      category: 'Wellness',
      lat: near.lat,
      lng: near.lng,
      maxParticipants: 30,
    });
    const start = new Date(2026, 11, 6, 19, 0);
    const table = buildHomeEventCompare([near, twin], {
      now,
      origin: HOME_COMPARE_ORIGIN,
      groups: [],
      forecasts: [forecastFor(start), forecastFor(start)],
    });
    const byId = Object.fromEntries(table.rows.map((row) => [row.id, row]));
    expect(byId.commute.betterIndexes).toEqual([]);
    expect(byId.rain.betterIndexes).toEqual([]);
    expect(byId.seats.betterIndexes).toEqual([]);

    const mixed = buildHomeEventCompare([near, indoor], {
      now,
      origin: HOME_COMPARE_ORIGIN,
      groups: [],
      forecasts: [forecastFor(start), forecastFor(start)],
    });
    const setting = mixed.rows.find((row) => row.id === 'setting')!;
    expect(setting.cells[0].el).toMatch(/ανοιχτό/i);
    expect(setting.cells[1].el).toMatch(/κλειστό/i);
    expect(setting.betterIndexes).toEqual([]);
  });

  it('does not invent commute ranks without an origin', () => {
    const table = buildHomeEventCompare([near, far], {
      now,
      origin: null,
      groups: [],
      forecasts: [null, null],
    });
    const commute = table.rows.find((row) => row.id === 'commute')!;
    expect(commute.cells.every((cell) => cell.el === '—')).toBe(true);
    expect(commute.betterIndexes).toEqual([]);
  });
});
