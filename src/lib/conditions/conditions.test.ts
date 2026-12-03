import { describe, expect, it, beforeEach } from 'vitest';
import type { Event, Group } from '../../types';
import { mockEvents } from '../../data/mockEvents';
import { buildAdvice, rainAdjustedLeaveBy, rainDelayMinutes } from './advice';
import { plannedAlerts } from './alerts';
import { relatedEvents, relatedForEvent } from './related';
import { attendanceChange, eventAttendance, markAttendanceSeen } from './attendance';
import { prefersSlot, suggestSlots } from './reschedule';
import { eventSetting } from './setting';
import { estimateTravel, leaveBy, roundForPrivacy, typicalTrafficFactor } from './traffic';
import { daysUntilForecast, forecastAt, forecastMatchingRequest, hourKey, parseForecast, type Forecast, type WeatherHour } from './weather';

function hour(time: string, over: Partial<WeatherHour> = {}): WeatherHour {
  return { time, tempC: 18, feelsC: 18, rainChance: 0, rainMm: 0, code: 1, windKmh: 10, isDay: true, ...over };
}

/** A forecast where the given local days are rainy all day. */
function forecastFrom(now: Date, rainyDays: string[] = []): Forecast {
  const hours: WeatherHour[] = [];
  const start = new Date(now);
  start.setHours(0, 0, 0, 0);
  for (let i = 0; i < 16 * 24; i++) {
    const d = new Date(start.getTime() + i * 3_600_000);
    const key = hourKey(d);
    const wet = rainyDays.includes(key.slice(0, 10));
    hours.push(hour(key, wet ? { rainChance: 90, rainMm: 3, code: 63 } : {}));
  }
  return { lat: 37.98, lng: 23.73, fetchedAt: now.getTime(), current: hours[0], hours, days: [] };
}

describe('weather', () => {
  it('parses Open-Meteo hourly data and finds the hour of an event', () => {
    const f = parseForecast(
      {
        current: { time: '2026-12-05T18:15', temperature_2m: 14.4, weather_code: 2, is_day: 0 },
        hourly: {
          time: ['2026-12-05T18:00', '2026-12-05T19:00'],
          temperature_2m: [14.2, 13.6],
          apparent_temperature: [12.9, 12.1],
          precipitation_probability: [10, 70],
          precipitation: [0, 1.4],
          weather_code: [2, 61],
          wind_speed_10m: [12, 18],
          is_day: [0, 0],
        },
      },
      37.98,
      23.73,
    );
    expect(f?.current?.tempC).toBe(14);
    const at = forecastAt(f, new Date(2026, 11, 5, 19, 30));
    expect(at).toMatchObject({ tempC: 14, rainChance: 70, code: 61 });
    expect(forecastAt(f, new Date(2026, 11, 9, 19))).toBeNull();
  });

  it('gives no reading at all when the service sent nothing usable', () => {
    expect(parseForecast({}, 37.98, 23.73)).toBeNull();
  });

  it('returns no forecast without coordinates and ignores a reading from another grid', () => {
    const concert = { lat: 37.97, lng: 23.72, fetchedAt: 1, current: null, hours: [], days: [] } as Forecast;
    expect(forecastMatchingRequest(concert, undefined, undefined)).toBeNull();
    expect(forecastMatchingRequest(concert, 37.99, 23.74)).toBeNull();
    expect(forecastMatchingRequest(concert, 37.97, 23.72)).toBe(concert);
  });

  it('counts the days until the 16-day forecast reaches a date', () => {
    const now = new Date(2026, 11, 1, 12);
    expect(daysUntilForecast(new Date(2026, 11, 10, 20), now)).toBe(0);
    expect(daysUntilForecast(new Date(2026, 11, 25, 20), now)).toBeGreaterThan(0);
  });
});

describe('event setting', () => {
  const byId = (id: string) => mockEvents.find((e) => e.id === id) as Event;
  it('reads outdoor, indoor and online from what the event says', () => {
    expect(eventSetting(byId('e1'))).toBe('outdoor'); // festival at Plateia Nerou
    expect(eventSetting(byId('e7'))).toBe('indoor'); // stand-up
    expect(eventSetting({ ...byId('e7'), title: 'Online stand-up night', lat: undefined, lng: undefined })).toBe('online');
  });
});

describe('traffic', () => {
  it('is heaviest on weekday rush hours and clear at night', () => {
    expect(typicalTrafficFactor(new Date(2026, 11, 2, 8, 30))).toBeGreaterThanOrEqual(1.5); // Wednesday
    expect(typicalTrafficFactor(new Date(2026, 11, 2, 23, 30))).toBe(1);
    expect(typicalTrafficFactor(new Date(2026, 11, 6, 9))).toBe(1); // Sunday morning
  });

  it('walks short distances and drives longer ones, slower at rush hour', () => {
    const from = { lat: 37.9755, lng: 23.7348 };
    const near = estimateTravel(from, { lat: 37.9761, lng: 23.7400 }, new Date(2026, 11, 2, 21));
    expect(near.mode).toBe('walk');
    const far = { lat: 37.9358, lng: 23.6865 };
    const rush = estimateTravel(from, far, new Date(2026, 11, 2, 18));
    const night = estimateTravel(from, far, new Date(2026, 11, 2, 23, 30));
    expect(rush.mode).toBe('drive');
    expect(rush.minutes).toBeGreaterThan(night.minutes);
    expect(rush.source).toBe('estimate');
  });

  it('leaves with a cushion and never sends the exact spot', () => {
    expect(leaveBy(new Date(2026, 11, 2, 20), 25).getHours()).toBe(19);
    expect(leaveBy(new Date(2026, 11, 2, 20), 25).getMinutes()).toBe(25);
    expect(roundForPrivacy(37.975512)).toBe(37.976);
  });
});

describe('advice', () => {
  const start = new Date(2026, 11, 5, 19);
  it('flags rain as a risk outdoors but only an umbrella indoors', () => {
    const wet = hour('2026-12-05T19:00', { rainChance: 80, rainMm: 2, code: 63 });
    const out = buildAdvice({ setting: 'outdoor', hour: wet, start });
    expect(out.level).toBe('risk');
    expect(out.weatherRisk).toBe(true);
    const inside = buildAdvice({ setting: 'indoor', hour: wet, start });
    expect(inside.level).toBe('watch');
    expect(inside.weatherRisk).toBe(false);
    expect(inside.tips.map((t) => t.id)).toContain('umbrella');
  });

  it('adds a long-trip warning in rain and a rush-hour tip', () => {
    const wet = hour('2026-12-05T19:00', { rainChance: 80, rainMm: 2, code: 63 });
    const tips = buildAdvice({
      setting: 'indoor',
      hour: wet,
      start,
      travel: { minutes: 45, km: 18, mode: 'drive', source: 'estimate', trafficFactor: 1.6 },
    }).tips.map((t) => t.id);
    expect(tips).toEqual(expect.arrayContaining(['umbrella', 'rain_slow', 'leave_early']));
  });

  it('warns about rain where the person starts, even for a dry venue', () => {
    const dry = hour('2026-12-05T19:00');
    const wetHome = hour('2026-12-05T18:00', { rainChance: 75, rainMm: 1.5, code: 61 });
    const travel = { minutes: 40, km: 20, mode: 'drive' as const, source: 'estimate' as const, trafficFactor: 1 };
    const out = buildAdvice({ setting: 'indoor', hour: dry, start, travel, originHour: wetHome, leaveAt: new Date(2026, 11, 5, 18, 10) });
    expect(out.tips.map((t) => t.id)).toEqual(expect.arrayContaining(['rain_start', 'rain_slow']));
    expect(out.tips.find((t) => t.id === 'rain_start')?.el).toContain('18:10');
    expect(rainDelayMinutes(travel, true)).toBe(5);
    expect(rainDelayMinutes({ ...travel, minutes: 90 }, true)).toBe(15);
    expect(rainDelayMinutes(travel, false)).toBe(0);
    const startAt = new Date(2026, 11, 5, 19, 0);
    const drive = { minutes: 30, km: 12, mode: 'drive' as const, source: 'estimate' as const, trafficFactor: 1 };
    const wetHour = hour('2026-12-05T19:00', { rainChance: 80, rainMm: 2, code: 63 });
    expect(rainAdjustedLeaveBy(startAt, drive, wetHour).getTime()).toBe(leaveBy(startAt, 35).getTime());
    expect(rainAdjustedLeaveBy(startAt, drive, hour('2026-12-05T19:00')).getTime()).toBe(leaveBy(startAt, 30).getTime());
  });

  it('mentions sunset only when it gets dark during an outdoor event', () => {
    const day = { date: '2026-12-05', code: 1, maxC: 18, minC: 9, rainChance: 5, sunset: '2026-12-05T17:08' };
    const walk = { setting: 'outdoor' as const, hour: hour('2026-12-05T16:00'), day };
    expect(buildAdvice({ ...walk, start: new Date(2026, 11, 5, 16), end: new Date(2026, 11, 5, 18) }).tips.map((t) => t.id)).toContain('sunset');
    expect(buildAdvice({ ...walk, start: new Date(2026, 11, 5, 7), end: new Date(2026, 11, 5, 9) }).tips.map((t) => t.id)).not.toContain('sunset');
  });

  it('is calm on a dry evening', () => {
    expect(buildAdvice({ setting: 'outdoor', hour: hour('2026-12-05T19:00'), start }).level).toBe('good');
  });
});

describe('rescheduling', () => {
  const now = new Date(2026, 11, 1, 10);
  const start = new Date(2026, 11, 3, 19); // Thursday 19:00, cancelled

  it('keeps the time of day, skips rainy days for outdoor events and busy evenings', () => {
    const rainy = ['2026-12-05', '2026-12-06'];
    const busy = [{ start: new Date(2026, 11, 4, 18), end: new Date(2026, 11, 4, 23) }];
    const s = suggestSlots({ start, durationHours: 2, setting: 'outdoor', forecast: forecastFrom(now, rainy), people: [], busy, now });
    expect(s).toHaveLength(3);
    for (const slot of s) {
      expect(slot.start.getHours()).toBe(19);
      expect(rainy).not.toContain(hourKey(slot.start).slice(0, 10));
      expect(hourKey(slot.start).slice(0, 10)).not.toBe('2026-12-04');
    }
  });

  it('prefers times the interested people said they are free', () => {
    const people = [['weekends'], ['weekends'], ['weekday_evenings'], undefined];
    const s = suggestSlots({ start, durationHours: 2, setting: 'indoor', forecast: null, people, busy: [], now });
    expect([0, 6]).toContain(s[0].start.getDay());
    expect(s[0]).toMatchObject({ fits: 2, stated: 3 });
    expect(prefersSlot(['flexible'], new Date(2026, 11, 2, 9))).toBe(true);
    expect(prefersSlot(undefined, new Date(2026, 11, 2, 9))).toBeNull();
  });
});

describe('attendance', () => {
  beforeEach(() => localStorage.clear());
  const groups = [
    { id: 'g1', eventId: 'e1', members: ['a', 'b'], targetSize: 4, status: 'pending' },
    { id: 'g2', eventId: 'e1', members: ['b', 'c', 'd'], targetSize: 3, status: 'confirmed' },
    { id: 'g3', eventId: 'e1', members: ['x'], targetSize: 3, status: 'cancelled' },
  ] as Group[];

  it('counts each person once across active groups', () => {
    expect(eventAttendance({ id: 'e1', maxParticipants: 10 }, groups)).toEqual({ going: 4, groups: 2, seatsLeft: 6, groupsShort: 1 });
  });

  it('reports who joined since the last look on this device', () => {
    expect(attendanceChange('e1', 4)).toEqual({ delta: 0, since: null });
    markAttendanceSeen('e1', 4, 1000);
    expect(attendanceChange('e1', 6)).toEqual({ delta: 2, since: 1000 });
  });
});

describe('alerts', () => {
  const now = new Date(2026, 11, 4, 10);
  const hike = { ...(mockEvents.find((e) => e.id === 'e10') as Event), date: '2026-12-05', time: '08:30' };
  const range = { start: new Date(2026, 11, 5, 8, 30), end: new Date(2026, 11, 5, 12, 30) };

  it('warns about rain on an outdoor plan tomorrow, once', () => {
    const f = forecastFrom(now, ['2026-12-05']);
    const alerts = plannedAlerts([{ event: hike, range }], () => f, new Set(), now);
    expect(alerts).toHaveLength(1);
    expect(alerts[0].el).toMatch(/^Αύριο 08:30 · .*Βροχή 90%/);
    expect(plannedAlerts([{ event: hike, range }], () => f, new Set([alerts[0].key]), now)).toHaveLength(0);
  });

  it('stays quiet in calm weather, without a forecast, or beyond 48 hours', () => {
    const calm = forecastFrom(now);
    expect(plannedAlerts([{ event: hike, range }], () => calm, new Set(), now)).toHaveLength(0);
    expect(plannedAlerts([{ event: hike, range }], () => null, new Set(), now)).toHaveLength(0);
    const later = { start: new Date(2026, 11, 8, 8, 30), end: new Date(2026, 11, 8, 12) };
    expect(plannedAlerts([{ event: hike, range: later }], () => forecastFrom(now, ['2026-12-08']), new Set(), now)).toHaveLength(0);
  });
});

describe('related events', () => {
  const base = { category: 'Hiking', tags: ['hiking'], description: '', duration: '2h', locationArea: 'Athens', lat: 37.98, lng: 23.73, isPaid: false, price: 0 } as unknown as Event;
  const ev = (id: string, date: string, time: string, over: Partial<Event> = {}) => ({ ...base, id, title: id, date, time, ...over }) as Event;
  const now = new Date(2026, 11, 1, 10);
  const hike = ev('hike', '2026-12-05', '18:00'); // Saturday
  const sameTimeHike = ev('clash', '2026-12-05', '18:30');
  const theatre = ev('theatre', '2026-12-05', '19:00', { category: 'Theatre', tags: ['theatre'], title: 'Theatre night' });
  const weekdayMorning = ev('morning', '2026-12-08', '09:00'); // Tuesday morning
  const sunday = ev('sunday', '2026-12-06', '18:00');
  const all = [hike, sameTimeHike, theatre, weekdayMorning, sunday];

  it('normally never competes with the event and keeps to the person’s free time', () => {
    const r = relatedForEvent(hike, all, { freeTime: ['weekends'], now });
    expect(r.sameTime).toEqual([]);
    const ids = r.other.map((e) => e.id);
    expect(ids).toEqual(['sunday']);
  });

  it('never suggests a time the person is busy', () => {
    const busy = [{ start: new Date(2026, 11, 6, 17), end: new Date(2026, 11, 6, 22) }];
    expect(relatedForEvent(hike, all, { busy, now }).other.map((e) => e.id)).not.toContain('sunday');
  });

  it('when cancelled, puts what else is on at the same day and time first', () => {
    const cancelled = { ...hike, status: 'cancelled' as const };
    const r = relatedForEvent(cancelled, all, { now, freeTime: ['weekends'] });
    expect(r.sameTime.map((e) => e.id)).toEqual(expect.arrayContaining(['clash', 'theatre']));
    expect(r.other.map((e) => e.id)).toEqual(['sunday']);
  });

  it('when likely rained off, the same-time list is indoors only', () => {
    const r = relatedForEvent(hike, all, { now, mode: 'at_risk' });
    expect(r.sameTime.map((e) => e.id)).toEqual(['theatre']);
    expect(relatedEvents(hike, all, [], now, 8, true)[0].id).toBe('theatre');
  });
});
