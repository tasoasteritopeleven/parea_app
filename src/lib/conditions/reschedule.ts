import type { EventSetting } from './setting';
import { typicalTrafficFactor } from './traffic';
import type { Forecast } from './weather';
import { FORECAST_HORIZON_DAYS, weatherKind, worstHourBetween } from './weather';

/** The schedule words people pick in onboarding and Settings, folded to three kinds of slot. */
export type SlotKind = 'weekend' | 'weekday_evening' | 'weekday_morning' | 'weekday_day';

const PREF_TO_SLOTS: Record<string, SlotKind[]> = {
  weekends: ['weekend'],
  weekday_evenings: ['weekday_evening'],
  weekday_eve: ['weekday_evening'],
  weekday_mornings: ['weekday_morning'],
  mornings: ['weekday_morning'],
  flexible: ['weekend', 'weekday_evening', 'weekday_morning', 'weekday_day'],
};

export function slotKind(when: Date): SlotKind {
  const day = when.getDay();
  if (day === 0 || day === 6) return 'weekend';
  const h = when.getHours();
  if (h >= 17) return 'weekday_evening';
  if (h < 12) return 'weekday_morning';
  return 'weekday_day';
}

/** True / false when the person said when they are free, null when they never did. */
export function prefersSlot(prefs: string[] | undefined, when: Date): boolean | null {
  if (!prefs || prefs.length === 0) return null;
  const kind = slotKind(when);
  return prefs.some((p) => (PREF_TO_SLOTS[p] ?? []).includes(kind));
}

export interface SlotReason {
  id: 'dry' | 'no_forecast' | 'light_traffic' | 'fits_people' | 'same_time';
  el: string;
  en: string;
}

export interface SlotSuggestion {
  start: Date;
  score: number;
  /** People whose stated availability fits this slot, out of those who stated one. */
  fits: number;
  stated: number;
  rainChance: number | null;
  trafficFactor: number;
  reasons: SlotReason[];
}

export interface SuggestInput {
  /** Original start: the suggestions keep its time of day. */
  start: Date;
  durationHours: number;
  setting: EventSetting;
  forecast: Forecast | null;
  /** Each interested person's availability (onboarding or Settings), possibly empty. */
  people: (string[] | undefined)[];
  /** Times the asking person is already busy (their other plans). */
  busy: { start: Date; end: Date }[];
  now?: Date;
  days?: number;
  count?: number;
}

function sameClockOn(day: Date, clock: Date): Date {
  const d = new Date(day);
  d.setHours(clock.getHours(), clock.getMinutes(), 0, 0);
  return d;
}

/**
 * Best new dates for an event that was cancelled or looks rained off. Each
 * candidate keeps the original time of day over the next two weeks (from two
 * days ahead, so there is time to organise) and is scored on:
 * - weather at that hour, for outdoor events (dry is best; beyond the 16-day
 *   forecast it counts as unknown, not as good),
 * - the usual traffic then,
 * - how many interested people said they are free at that kind of time,
 * and never overlaps the person's other plans.
 */
export function suggestSlots(input: SuggestInput): SlotSuggestion[] {
  const now = input.now ?? new Date();
  const days = input.days ?? 14;
  const count = input.count ?? 3;
  const stated = input.people.filter((p) => p && p.length > 0).length;
  const out: SlotSuggestion[] = [];

  for (let i = 2; i <= days + 1; i++) {
    const day = new Date(now);
    day.setDate(day.getDate() + i);
    const start = sameClockOn(day, input.start);
    const end = new Date(start.getTime() + input.durationHours * 3_600_000);
    if (input.busy.some((b) => b.start < end && start < b.end)) continue;
    if (start.getTime() === input.start.getTime()) continue;

    const reasons: SlotReason[] = [];
    let weather = 0.6; // unknown
    let rainChance: number | null = null;
    const inHorizon = (start.getTime() - now.getTime()) / 86_400_000 < FORECAST_HORIZON_DAYS - 1;
    const hour = inHorizon ? worstHourBetween(input.forecast, start, end) : null;
    if (hour) {
      rainChance = hour.rainChance;
      const stormy = weatherKind(hour.code) === 'storm';
      weather = stormy ? 0 : 1 - hour.rainChance / 100;
      if (hour.windKmh >= 50) weather *= 0.5;
      if (!stormy && hour.rainChance < 30) reasons.push({ id: 'dry', el: `Χωρίς βροχή · ${hour.tempC}°`, en: `Dry · ${hour.tempC}°` });
    } else if (input.setting === 'outdoor') {
      reasons.push({ id: 'no_forecast', el: 'Χωρίς πρόγνωση ακόμη', en: 'No forecast yet' });
    }

    const trafficFactor = typicalTrafficFactor(new Date(start.getTime() - 30 * 60_000));
    const traffic = 1 / trafficFactor;
    if (trafficFactor < 1.2) reasons.push({ id: 'light_traffic', el: 'Ήσυχοι δρόμοι', en: 'Quiet roads' });

    const fits = input.people.filter((p) => prefersSlot(p, start) === true).length;
    const people = stated > 0 ? fits / stated : 0.5;
    if (stated > 0 && fits > 0) {
      reasons.push({
        id: 'fits_people',
        el: `Βολεύει ${fits} από ${stated}`,
        en: `Suits ${fits} of ${stated}`,
      });
    }

    const weatherWeight = input.setting === 'outdoor' ? 0.45 : input.setting === 'online' ? 0 : 0.15;
    const peopleWeight = 0.4;
    const trafficWeight = input.setting === 'online' ? 0 : 0.15;
    const soonBonus = 0.05 * (1 - i / (days + 2)); // nearer dates keep momentum
    const score = weatherWeight * weather + peopleWeight * people + trafficWeight * traffic + soonBonus;
    out.push({ start, score, fits, stated, rainChance, trafficFactor, reasons });
  }

  return out
    .sort((a, b) => b.score - a.score || a.start.getTime() - b.start.getTime())
    .slice(0, count);
}
