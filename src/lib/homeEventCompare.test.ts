import { describe, expect, it } from 'vitest';
import type { Event, Group } from '../types';
import { mockEvents } from '../data/mockEvents';
import type { Forecast, WeatherHour } from './conditions/weather';
import { hourKey } from './conditions/weather';
import { rainAdjustedLeaveBy, rainDelayMinutes } from './conditions/advice';
import { estimateTravel, leaveBy } from './conditions/traffic';
import {
  betterCellIndexes,
  buildHomeEventCompare,
  categoryPrepNote,
  forecastForCompareSlot,
  HOME_COMPARE_ORIGIN,
  pinHeroEventId,
  resolvePinnedHeroEvents,
  unpinHeroEventId,
} from './homeEventCompare';

function hour(time: string, over: Partial<WeatherHour> = {}): WeatherHour {
  return { time, tempC: 18, feelsC: 18, rainChance: 8, rainMm: 0, code: 1, windKmh: 10, isDay: true, ...over };
}

function forecastFor(start: Date, over: Partial<WeatherHour> = {}, lat = 37.98, lng = 23.73): Forecast {
  const key = hourKey(start);
  const hours = [hour(key, over)];
  return { lat, lng, fetchedAt: start.getTime(), current: hours[0], hours, days: [] };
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
      forecasts: [
        forecastFor(start, { rainChance: 8, code: 1 }, near.lat, near.lng),
        forecastFor(start, { rainChance: 40, code: 61 }, far.lat, far.lng),
      ],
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
      forecasts: [
        forecastFor(start, {}, near.lat, near.lng),
        forecastFor(start, {}, twin.lat, twin.lng),
      ],
    });
    const byId = Object.fromEntries(table.rows.map((row) => [row.id, row]));
    expect(byId.commute.betterIndexes).toEqual([]);
    expect(byId.rain.betterIndexes).toEqual([]);
    expect(byId.seats.betterIndexes).toEqual([]);

    const mixed = buildHomeEventCompare([near, indoor], {
      now,
      origin: HOME_COMPARE_ORIGIN,
      groups: [],
      forecasts: [
        forecastFor(start, {}, near.lat, near.lng),
        forecastFor(start, {}, indoor.lat, indoor.lng),
      ],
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

  it('labels commute and leave-by as central Athens when the fallback origin is used', () => {
    const start = new Date(2026, 11, 6, 19, 0);
    const fallback = buildHomeEventCompare([near, indoor], {
      now,
      origin: HOME_COMPARE_ORIGIN,
      originFromUser: false,
      groups: [],
      forecasts: [
        forecastFor(start, {}, near.lat, near.lng),
        forecastFor(start, {}, indoor.lat, indoor.lng),
      ],
    });
    expect(fallback.rows.find((row) => row.id === 'commute')?.labelEl).toMatch(/Αθήνας/);
    expect(fallback.rows.find((row) => row.id === 'leave')?.labelEn).toMatch(/central Athens/);

    const live = buildHomeEventCompare([near, indoor], {
      now,
      origin: { lat: 37.96, lng: 23.7 },
      originFromUser: true,
      groups: [],
      forecasts: [
        forecastFor(start, {}, near.lat, near.lng),
        forecastFor(start, {}, indoor.lat, indoor.lng),
      ],
    });
    expect(live.rows.find((row) => row.id === 'commute')?.labelEl).toBe('Πόσο θα κάνω να πάω');
    expect(live.rows.find((row) => row.id === 'leave')?.labelEn).toBe('Leave by');
  });

  it('uses the Πριν πας rain delay so a wet drive must leave earlier', () => {
    const start = new Date(2026, 11, 6, 19, 0);
    const dryHour = hour(hourKey(start), { rainChance: 8, code: 1 });
    const wetHour = hour(hourKey(start), { rainChance: 80, rainMm: 2, code: 63 });
    const travel = estimateTravel(HOME_COMPARE_ORIGIN, { lat: far.lat!, lng: far.lng! }, start);
    expect(travel.mode).toBe('drive');
    const extra = rainDelayMinutes(travel, true);
    expect(extra).toBeGreaterThan(0);

    const table = buildHomeEventCompare([far, { ...far, id: 'far-wet', title: 'Wet hike' }], {
      now,
      origin: HOME_COMPARE_ORIGIN,
      groups: [],
      forecasts: [
        forecastFor(start, { rainChance: 8, code: 1 }, far.lat, far.lng),
        forecastFor(start, { rainChance: 80, rainMm: 2, code: 63 }, far.lat, far.lng),
      ],
    });
    const leave = table.rows.find((row) => row.id === 'leave')!;
    const dryLeave = rainAdjustedLeaveBy(start, travel, dryHour);
    const wetLeave = rainAdjustedLeaveBy(start, travel, wetHour);
    expect(wetLeave.getTime()).toBe(leaveBy(start, travel.minutes + extra).getTime());
    expect(wetLeave.getTime()).toBeLessThan(dryLeave.getTime());
    expect(leave.cells[0].el.startsWith(hmFor(dryLeave))).toBe(true);
    expect(leave.cells[1].el.startsWith(hmFor(wetLeave))).toBe(true);
    expect(leave.betterIndexes).toEqual([0]);
  });

  it('still applies an Athens rain buffer when location is off and the venue is dry', () => {
    const start = new Date(2026, 11, 6, 19, 0);
    const travel = estimateTravel(HOME_COMPARE_ORIGIN, { lat: far.lat!, lng: far.lng! }, start);
    expect(travel.mode).toBe('drive');
    const extra = rainDelayMinutes(travel, true);
    expect(extra).toBeGreaterThan(0);
    const leaveAt = leaveBy(start, travel.minutes);
    const dryHour = hour(hourKey(start), { rainChance: 5, code: 1 });
    const wetAthensHour = hour(hourKey(leaveAt), { rainChance: 82, rainMm: 2.4, code: 63 });
    const wetAthens: Forecast = {
      lat: HOME_COMPARE_ORIGIN.lat,
      lng: HOME_COMPARE_ORIGIN.lng,
      fetchedAt: start.getTime(),
      current: wetAthensHour,
      hours: [wetAthensHour],
      days: [],
    };
    const table = buildHomeEventCompare([far, indoor], {
      now,
      origin: HOME_COMPARE_ORIGIN,
      originFromUser: false,
      originForecast: wetAthens,
      groups: [],
      forecasts: [
        forecastFor(start, { rainChance: 5, code: 1 }, far.lat, far.lng),
        forecastFor(start, { rainChance: 4, code: 1 }, indoor.lat, indoor.lng),
      ],
    });
    const leave = table.rows.find((row) => row.id === 'leave')!;
    const rain = table.rows.find((row) => row.id === 'rain')!;
    const dryLeave = rainAdjustedLeaveBy(start, travel, dryHour);
    const buffered = rainAdjustedLeaveBy(start, travel, dryHour, wetAthensHour);
    expect(buffered.getTime()).toBe(leaveBy(start, travel.minutes + extra).getTime());
    expect(buffered.getTime()).toBeLessThan(dryLeave.getTime());
    expect(rain.cells[0].el).toBe('5%');
    expect(leave.cells[0].el.startsWith(hmFor(buffered))).toBe(true);
    expect(leave.cells[0].el.startsWith(hmFor(dryLeave))).toBe(false);
  });

  it('keeps start-hour weather/rain rows but leave-by uses the wettest hour in the outing', () => {
    const start = new Date(2026, 11, 6, 19, 0);
    const later = new Date(2026, 11, 6, 20, 0);
    const dryStart = hour(hourKey(start), { rainChance: 8, code: 1, tempC: 17 });
    const wetLater = hour(hourKey(later), { rainChance: 88, rainMm: 3, code: 63, tempC: 14 });
    const mixed: Forecast = {
      lat: far.lat!,
      lng: far.lng!,
      fetchedAt: start.getTime(),
      current: dryStart,
      hours: [dryStart, wetLater],
      days: [],
    };
    const travel = estimateTravel(HOME_COMPARE_ORIGIN, { lat: far.lat!, lng: far.lng! }, start);
    const extra = rainDelayMinutes(travel, true);
    expect(extra).toBeGreaterThan(0);

    const table = buildHomeEventCompare([far, indoor], {
      now,
      origin: HOME_COMPARE_ORIGIN,
      originFromUser: false,
      groups: [],
      forecasts: [
        mixed,
        forecastFor(start, { rainChance: 6, code: 1 }, indoor.lat, indoor.lng),
      ],
    });
    const weather = table.rows.find((row) => row.id === 'weather')!;
    const rain = table.rows.find((row) => row.id === 'rain')!;
    const leave = table.rows.find((row) => row.id === 'leave')!;
    expect(rain.cells[0].el).toBe('8%');
    expect(weather.cells[0].el).toContain('17°');
    expect(rain.cells[0].el).not.toBe('88%');

    const startOnlyLeave = rainAdjustedLeaveBy(start, travel, dryStart);
    const worstLeave = rainAdjustedLeaveBy(start, travel, wetLater);
    expect(worstLeave.getTime()).toBe(leaveBy(start, travel.minutes + extra).getTime());
    expect(worstLeave.getTime()).toBeLessThan(startOnlyLeave.getTime());
    expect(leave.cells[0].el.startsWith(hmFor(worstLeave))).toBe(true);
    expect(leave.cells[0].el.startsWith(hmFor(startOnlyLeave))).toBe(false);
  });

  it('drops the first of three pins without keeping that venue forecast on the next outing', () => {
    const start = new Date(2026, 11, 6, 19, 0);
    const concert = eventAt('concert', {
      title: 'Release gig',
      category: 'Live Music',
      tags: ['festival'],
      lat: 37.9358,
      lng: 23.6865,
      maxParticipants: 300,
    });
    const coffee: Event = {
      ...eventAt('coffee', {
        title: 'Copilot coffee',
        category: 'Food & drink',
        exactLocation: 'A neighbourhood café',
        lat: 37.98,
        lng: 23.73,
        maxParticipants: 4,
      }),
      lat: undefined,
      lng: undefined,
    };
    const film = eventAt('film', {
      title: 'Museum night',
      category: 'Museums',
      exactLocation: 'Indoor hall',
      lat: 37.9756,
      lng: 23.7418,
      maxParticipants: 20,
    });
    const concertForecast = forecastFor(start, { rainChance: 90, rainMm: 4, code: 63, tempC: 9 }, concert.lat, concert.lng);
    const filmForecast = forecastFor(start, { rainChance: 5, code: 1, tempC: 16 }, film.lat, film.lng);
    const loaded = [concertForecast, null, filmForecast];
    const pinned = pinHeroEventId(pinHeroEventId(['concert'], 'coffee', 'add'), 'film', 'add');
    expect(pinned).toEqual(['concert', 'coffee', 'film']);

    const remainingIds = unpinHeroEventId(pinned, 'concert');
    const remaining = resolvePinnedHeroEvents([concert, coffee, film], remainingIds);
    expect(remaining.map((row) => row.id)).toEqual(['coffee', 'film']);

    const staleHooks = [loaded[0], loaded[1]];
    expect(forecastForCompareSlot(remaining[0], staleHooks[0])).toBeNull();
    expect(forecastForCompareSlot(remaining[1], staleHooks[1])).toBeNull();

    const table = buildHomeEventCompare(remaining, {
      now,
      origin: HOME_COMPARE_ORIGIN,
      groups: [],
      forecasts: remaining.map((event, index) => forecastForCompareSlot(event, staleHooks[index])),
    });
    const weather = table.rows.find((row) => row.id === 'weather')!;
    const rain = table.rows.find((row) => row.id === 'rain')!;
    expect(weather.cells[0].el).toBe('—');
    expect(weather.cells[1].el).toBe('—');
    expect(rain.cells[0].el).toBe('—');
    expect(rain.cells.every((cell) => !cell.el.includes('90'))).toBe(true);
  });
});

function hmFor(date: Date): string {
  return `${String(date.getHours()).padStart(2, '0')}:${String(date.getMinutes()).padStart(2, '0')}`;
}
