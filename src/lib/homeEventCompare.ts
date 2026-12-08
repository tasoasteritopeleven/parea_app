import type { Event, Group } from '../types';
import { buildAdvice, rainAdjustedLeaveBy } from './conditions/advice';
import { eventAttendance } from './conditions/attendance';
import { buildExtendedTips } from './conditions/readiness';
import { eventSetting, SETTING_LABEL } from './conditions/setting';
import {
  estimateTravel,
  leaveBy,
  trafficLevel,
  TRAFFIC_LABEL,
  type TravelEstimate,
} from './conditions/traffic';
import {
  forecastAt,
  forecastMatchingRequest,
  weatherKind,
  worstHourBetween,
  WEATHER_LABEL,
  type Forecast,
} from './conditions/weather';
import { formatPlanWhen } from './dateLocale';
import { getEventDateRange } from './eventCalendarExport';

export const MAX_PINNED_HERO_EVENTS = 3;

/** Same Athens fallback the greeting weather badge uses when location is off. */
export const HOME_COMPARE_ORIGIN = { lat: 37.9838, lng: 23.7275 };

export type CompareRowId =
  | 'commute'
  | 'traffic'
  | 'weather'
  | 'prep'
  | 'seats'
  | 'setting'
  | 'rain'
  | 'leave';

export interface CompareCell {
  el: string;
  en: string;
  /** Lower is better. Missing means this cell cannot be ranked. */
  rank?: number;
}

export interface CompareColumn {
  eventId: string;
  title: string;
  whenEl: string;
  whenEn: string;
}

export interface CompareRow {
  id: CompareRowId;
  labelEl: string;
  labelEn: string;
  cells: CompareCell[];
  betterIndexes: number[];
}

export interface HomeEventCompareTable {
  columns: CompareColumn[];
  rows: CompareRow[];
}

export interface HomeEventCompareContext {
  now: Date;
  origin: { lat: number; lng: number } | null;
  /** True when `origin` is the person's shared position, not the Athens fallback. */
  originFromUser?: boolean;
  groups: Group[];
  forecasts: Array<Forecast | null | undefined>;
  originForecast?: Forecast | null;
  travels?: Array<TravelEstimate | null | undefined>;
}

/** Bind a column-slot forecast to this outing's grid; missing coords yield none. */
export function forecastForCompareSlot(
  event: Pick<Event, 'lat' | 'lng'> | undefined,
  forecast: Forecast | null | undefined,
): Forecast | null {
  return forecastMatchingRequest(forecast, event?.lat, event?.lng);
}

export function pinHeroEventId(ids: readonly string[], id: string, mode: 'select' | 'add'): string[] {
  if (mode === 'add') {
    if (ids.includes(id) || ids.length >= MAX_PINNED_HERO_EVENTS) return [...ids];
    return [...ids, id];
  }
  if (ids.length <= 1) return [id];
  return [...ids];
}

export function unpinHeroEventId(ids: readonly string[], id: string): string[] {
  return ids.filter((row) => row !== id);
}

export function resolvePinnedHeroEvents(events: readonly Event[], ids: readonly string[]): Event[] {
  const found: Event[] = [];
  for (const id of ids) {
    const event = events.find((row) => row.id === id);
    if (event) found.push(event);
    if (found.length >= MAX_PINNED_HERO_EVENTS) break;
  }
  return found;
}

/**
 * Existing category packing copy only (adventure section / hike card).
 * Does not invent picnic or gym kits.
 */
export function categoryPrepNote(event: Event): { el: string; en: string } | null {
  if (event.route) {
    return {
      el: 'Πάρε νερό, καπέλο και κλειστά παπούτσια.',
      en: 'Bring water, a hat and closed shoes.',
    };
  }
  if (event.category === 'Hiking') {
    return {
      el: 'Απαιτούνται μποτάκια πεζοπορίας. Φέρτε νερό.',
      en: 'Hiking boots required. Bring water.',
    };
  }
  if (event.category === 'Nearby escapes') {
    return {
      el: 'Διανυκτέρευση. Μοιρασμένα έξοδα.',
      en: 'Overnight stay. Shared expenses.',
    };
  }
  return null;
}

export function betterCellIndexes(cells: readonly CompareCell[]): number[] {
  if (cells.length < 2) return [];
  if (cells.some((cell) => cell.rank === undefined)) return [];
  const ranks = cells.map((cell) => cell.rank as number);
  const min = Math.min(...ranks);
  const winners = ranks.map((rank, index) => (rank === min ? index : -1)).filter((index) => index >= 0);
  return winners.length === cells.length ? [] : winners;
}

function hm(date: Date): string {
  return `${String(date.getHours()).padStart(2, '0')}:${String(date.getMinutes()).padStart(2, '0')}`;
}

function dash(): CompareCell {
  return { el: '—', en: '—' };
}

function coordsOf(event: Event): { lat: number; lng: number } | null {
  return typeof event.lat === 'number' && typeof event.lng === 'number'
    ? { lat: event.lat, lng: event.lng }
    : null;
}

function prepCell(event: Event, ctx: HomeEventCompareContext, index: number, start: Date | null): CompareCell {
  const category = categoryPrepNote(event);
  if (category) return { el: category.el, en: category.en };

  const setting = eventSetting(event);
  const forecast = forecastForCompareSlot(event, ctx.forecasts[index]);
  const hour = start ? forecastAt(forecast, start) : null;
  const day = forecast && start ? forecast.days.find((row) => row.date === start.toISOString().slice(0, 10)) ?? null : null;
  const travel = travelFor(event, ctx, index, start);
  const advice = start ? buildAdvice({ setting, hour, day, start, travel }) : null;
  const tips = buildExtendedTips({
    baseTips: advice?.tips ?? [],
    setting,
    hour,
    originHour: null,
    day,
    travel,
    start: start ?? new Date(0),
    end: getEventDateRange(event)?.end ?? null,
  });
  const first = tips[0];
  if (!first) return dash();
  return { el: first.el, en: first.en };
}

function travelFor(
  event: Event,
  ctx: HomeEventCompareContext,
  index: number,
  start: Date | null,
): TravelEstimate | null {
  const live = ctx.travels?.[index];
  if (live) return live;
  const coords = coordsOf(event);
  if (!ctx.origin || !coords || !start) return null;
  return estimateTravel(ctx.origin, coords, start);
}

function commuteCell(travel: TravelEstimate | null): CompareCell {
  if (!travel) return dash();
  const unitEl = travel.mode === 'walk' ? '′ περπάτημα' : '′';
  const unitEn = travel.mode === 'walk' ? ' min walk' : ' min';
  return {
    el: `${travel.minutes}${unitEl}`,
    en: `${travel.minutes}${unitEn}`,
    rank: travel.minutes,
  };
}

function trafficCell(travel: TravelEstimate | null): CompareCell {
  if (!travel || travel.mode === 'walk') {
    if (travel?.mode === 'walk') {
      return { el: 'Με τα πόδια', en: 'On foot', rank: 0 };
    }
    return dash();
  }
  const level = trafficLevel(travel.trafficFactor);
  const rank = level === 'light' ? 0 : level === 'moderate' ? 1 : 2;
  return { el: TRAFFIC_LABEL[level].el, en: TRAFFIC_LABEL[level].en, rank };
}

function weatherCell(hour: ReturnType<typeof forecastAt>): CompareCell {
  if (!hour) return dash();
  const kind = weatherKind(hour.code);
  const label = WEATHER_LABEL[kind];
  return {
    el: `${hour.tempC}° · ${label.el}`,
    en: `${hour.tempC}° · ${label.en}`,
    rank: hour.rainChance,
  };
}

function rainCell(hour: ReturnType<typeof forecastAt>): CompareCell {
  if (!hour) return dash();
  return {
    el: `${hour.rainChance}%`,
    en: `${hour.rainChance}%`,
    rank: hour.rainChance,
  };
}

function seatsCell(event: Event, groups: Group[]): CompareCell {
  const attendance = eventAttendance(event, groups);
  if (attendance.seatsLeft === null) {
    return { el: 'Χωρίς όριο', en: 'No cap', rank: -1 };
  }
  if (attendance.seatsLeft === 0) {
    return { el: 'Γεμάτο', en: 'Full', rank: 10_000 };
  }
  const fill =
    event.maxParticipants > 0 ? Math.round((attendance.going / event.maxParticipants) * 100) : null;
  const fillEl = fill === null ? '' : ` · ${fill}%`;
  const fillEn = fill === null ? '' : ` · ${fill}% full`;
  return {
    el: `${attendance.seatsLeft} θέσεις${fillEl}`,
    en: `${attendance.seatsLeft} seats${fillEn}`,
    rank: -attendance.seatsLeft,
  };
}

function settingCell(event: Event): CompareCell {
  const setting = eventSetting(event);
  return { el: SETTING_LABEL[setting].el, en: SETTING_LABEL[setting].en };
}

function leaveCell(
  start: Date | null,
  travel: TravelEstimate | null,
  now: Date,
  hour: ReturnType<typeof forecastAt>,
  originForecast: Forecast | null | undefined,
): CompareCell {
  if (!start || !travel) return dash();
  const originHour = forecastAt(originForecast ?? null, leaveBy(start, travel.minutes));
  const leave = rainAdjustedLeaveBy(start, travel, hour, originHour);
  const slack = Math.round((leave.getTime() - now.getTime()) / 60_000);
  const clock = hm(leave);
  const status =
    slack < 0
      ? { el: 'έφυγε η ώρα', en: 'already late' }
      : slack < 20
        ? { el: 'οριακά', en: 'tight' }
        : { el: 'έγκαιρα', en: 'on time' };
  return {
    el: `${clock} · ${status.el}`,
    en: `${clock} · ${status.en}`,
    rank: -slack,
  };
}

function row(id: CompareRowId, labelEl: string, labelEn: string, cells: CompareCell[]): CompareRow {
  return { id, labelEl, labelEn, cells, betterIndexes: betterCellIndexes(cells) };
}

export function buildHomeEventCompare(
  events: readonly Event[],
  ctx: HomeEventCompareContext,
): HomeEventCompareTable {
  const columns: CompareColumn[] = events.map((event) => ({
    eventId: event.id,
    title: event.title,
    whenEl: formatPlanWhen(event.date, event.time, 'el', ctx.now),
    whenEn: formatPlanWhen(event.date, event.time, 'en', ctx.now),
  }));

  const commutes: CompareCell[] = [];
  const traffics: CompareCell[] = [];
  const weathers: CompareCell[] = [];
  const preps: CompareCell[] = [];
  const seats: CompareCell[] = [];
  const settings: CompareCell[] = [];
  const rains: CompareCell[] = [];
  const leaves: CompareCell[] = [];

  const originBound = ctx.origin
    ? forecastMatchingRequest(ctx.originForecast ?? null, ctx.origin.lat, ctx.origin.lng)
    : ctx.originForecast ?? null;

  events.forEach((event, index) => {
    const range = getEventDateRange(event);
    const start = range?.start ?? null;
    const travel = travelFor(event, ctx, index, start);
    const forecast = forecastForCompareSlot(event, ctx.forecasts[index]);
    const hour = start ? forecastAt(forecast, start) : null;
    const worstHour = start && range?.end ? worstHourBetween(forecast, start, range.end) : hour;
    commutes.push(commuteCell(travel));
    traffics.push(trafficCell(travel));
    weathers.push(weatherCell(hour));
    preps.push(prepCell(event, ctx, index, start));
    seats.push(seatsCell(event, ctx.groups));
    settings.push(settingCell(event));
    rains.push(rainCell(hour));
    leaves.push(leaveCell(start, travel, ctx.now, worstHour, originBound));
  });

  const athensFallback = Boolean(ctx.origin) && !ctx.originFromUser;
  const commuteLabel = athensFallback
    ? ({ el: 'Πόσο θα κάνω να πάω · από κέντρο Αθήνας', en: 'Commute time · from central Athens' } as const)
    : ({ el: 'Πόσο θα κάνω να πάω', en: 'Commute time' } as const);
  const leaveLabel = athensFallback
    ? ({ el: 'Φύγε ως · από κέντρο Αθήνας', en: 'Leave by · from central Athens' } as const)
    : ({ el: 'Φύγε ως', en: 'Leave by' } as const);

  return {
    columns,
    rows: [
      row('commute', commuteLabel.el, commuteLabel.en, commutes),
      row('traffic', 'Κίνηση', 'Traffic', traffics),
      row('weather', 'Καιρός στην έναρξη', 'Weather at start', weathers),
      row('prep', 'Προετοιμασία πριν φύγεις', 'Prep before you go', preps),
      row('seats', 'Θέσεις', 'Seats left', seats),
      row('setting', 'Χώρος', 'Indoor / outdoor', settings),
      row('rain', 'Βροχή στην έναρξη', 'Rain at start', rains),
      row('leave', leaveLabel.el, leaveLabel.en, leaves),
    ],
  };
}
