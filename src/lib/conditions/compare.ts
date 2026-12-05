import { getEventDateRange } from '../eventCalendarExport';
import { isLiveCatalogEvent } from '../eventDisplay';
import { parseDurationHours } from '../miniOutings';
import type { Event, Group, User } from '../../types';
import { isWet, rainAdjustedLeaveBy } from './advice';
import { eventAttendance } from './attendance';
import { computeEventReadiness } from './readiness';
import { eventSetting, type EventSetting } from './setting';
import { leaveBy, trafficLevel, typicalTrafficFactor, type TrafficLevel, type TravelEstimate } from './traffic';
import { estimateOutingCost, formatEuroRange, type OutingCostBreakdown } from './outingCost';
import { forecastAt, worstHourBetween, type Forecast, type WeatherHour } from './weather';

export const MAX_COMPARE_EVENTS = 4;

export type ComparePriority = 'balanced' | 'commute' | 'weather' | 'prep' | 'cost';

export type PrepEffort = 'light' | 'moderate' | 'specialized';

export interface PrepItem {
  id: string;
  el: string;
  en: string;
}

export interface EventPrepProfile {
  effort: PrepEffort;
  /** 0..100 where higher means easier / less equipment needed. */
  easeScore: number;
  items: PrepItem[];
}

export interface CompareEventInput {
  event: Event;
  forecast: Forecast | null;
  travel: TravelEstimate | null;
  groups: Group[];
  /** Forecast at the commute origin (Athens fallback when location is off). */
  originForecast?: Forecast | null;
}

export interface ComparedEventMetrics {
  event: Event;
  cancelled: boolean;
  setting: EventSetting;
  start: Date | null;
  end: Date | null;
  durationHours: number;
  hour: WeatherHour | null;
  travel: TravelEstimate | null;
  leaveAt: Date | null;
  traffic: TrafficLevel;
  prep: EventPrepProfile;
  attendance: ReturnType<typeof eventAttendance>;
  priceEur: number;
  outingCost: OutingCostBreakdown;
  scores: {
    weather: number;
    commute: number;
    prep: number;
    crowd: number;
    cost: number;
    overall: number;
  };
  isWinner: boolean;
  reasons: Array<{ el: string; en: string }>;
}

export interface CompareScheduleSummary {
  hasOverlap: boolean;
  sameDay: boolean;
  overlapIds: Set<string>;
}

export interface ComparisonSummary {
  items: ComparedEventMetrics[];
  winnerId: string | null;
  schedule: CompareScheduleSummary;
  best: {
    weather: Set<string>;
    commute: Set<string>;
    prep: Set<string>;
    cost: Set<string>;
    crowd: Set<string>;
  };
}

const clamp = (n: number, min = 0, max = 100) => Math.max(min, Math.min(max, Math.round(n)));

const normalizeText = (value: string): string =>
  value
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase();

function eventRange(event: Event): { start: Date | null; end: Date | null; durationHours: number } {
  const durationHours = parseDurationHours(event.duration);
  const range = getEventDateRange(event);
  const start = range?.start ?? null;
  const end = range?.end ?? (start ? new Date(start.getTime() + durationHours * 3_600_000) : null);
  return { start, end, durationHours };
}

/** True when two events have overlapping active time windows. */
export function eventsOverlap(a: Event, b: Event): boolean {
  const ra = eventRange(a);
  const rb = eventRange(b);
  if (!ra.start || !ra.end || !rb.start || !rb.end) return false;
  return ra.start.getTime() < rb.end.getTime() && rb.start.getTime() < ra.end.getTime();
}

/** True when two events happen on the same calendar day within 3 hours of each other. */
export function eventsClashOrNear(a: Event, b: Event): boolean {
  if (eventsOverlap(a, b)) return true;
  if (a.date !== b.date) return false;
  const ra = eventRange(a);
  const rb = eventRange(b);
  if (!ra.start || !rb.start) return true;
  return Math.abs(ra.start.getTime() - rb.start.getTime()) <= 3 * 3_600_000;
}

/**
 * Returns live in-person events that clash with or occur near `anchor`,
 * excluding any IDs already selected for comparison.
 */
export function findSameSlotEvents(anchor: Event, allEvents: Event[], excludeIds: Set<string>): Event[] {
  const anchorStart = eventRange(anchor).start?.getTime() ?? 0;
  return allEvents
    .filter((e) => !excludeIds.has(e.id) && eventSetting(e) !== 'online' && isLiveCatalogEvent(e))
    .filter((e) => eventsClashOrNear(anchor, e))
    .sort((a, b) => {
      const aOverlap = eventsOverlap(anchor, a) ? 0 : 1;
      const bOverlap = eventsOverlap(anchor, b) ? 0 : 1;
      if (aOverlap !== bOverlap) return aOverlap - bOverlap;
      const da = Math.abs((eventRange(a).start?.getTime() ?? 0) - anchorStart);
      const db = Math.abs((eventRange(b).start?.getTime() ?? 0) - anchorStart);
      return da - db;
    });
}

/**
 * Infers required gear / props and preparation effort from an event's category,
 * title, tags, description, indoor/outdoor setting, and live weather.
 */
export function inferEventPrepProfile(
  event: Event,
  setting: EventSetting,
  hour: WeatherHour | null,
): EventPrepProfile {
  const text = normalizeText(
    [event.category, event.title, event.description, ...(event.tags ?? [])].filter(Boolean).join(' '),
  );

  const items: PrepItem[] = [];
  const push = (item: PrepItem) => {
    if (!items.some((x) => x.id === item.id)) items.push(item);
  };

  let effort: PrepEffort = 'light';

  if (/(?:\b(?:hiking|hike|hikes|trail|trails|mountain|mountaineering|trek|trekking)\b|πεζοπορ|βουνο|μονοπατ|παρνηθ|υμηττ|πεντελ|ορειβασ)/.test(text)) {
    effort = 'specialized';
    push({ id: 'hiking_boots', el: 'Ορειβατικά μποτάκια', en: 'Hiking boots' });
    push({ id: 'water_snack', el: 'Νερό & ελαφρύ σνακ', en: 'Water & trail snack' });
    push({ id: 'daypack', el: 'Σακίδιο & αντιανεμικό', en: 'Daypack & windbreaker' });
  } else if (/(?:\b(?:climb|climbing|boulder|bouldering|ski|skiing|snowboard|kayak|kayaking|sup|surf|surfing|sailing)\b|αναρριχ|ιστιοπλο)/.test(text)) {
    effort = 'specialized';
    push({ id: 'sport_gear', el: 'Ειδικός αθλητικός εξοπλισμός', en: 'Specialized sport gear' });
    push({ id: 'sport_attire', el: 'Αθλητικό ντύσιμο', en: 'Activewear' });
    push({ id: 'water', el: 'Μπουκάλι νερό', en: 'Water bottle' });
  } else if (/(?:\b(?:cycling|bike|bicycle)\b|ποδηλατ)/.test(text)) {
    effort = 'specialized';
    push({ id: 'bike_helmet', el: 'Ποδήλατο & κράνος', en: 'Bike & helmet' });
    push({ id: 'water', el: 'Νερό & άνετα αθλητικά', en: 'Water & activewear' });
  } else if (/(?:\b(?:photo|photography|camera|sketch|sketching|paint|painting)\b|φωτογραφ|ζωγραφ)/.test(text)) {
    effort = 'moderate';
    push({ id: 'camera', el: 'Κάμερα ή φορτισμένο κινητό', en: 'Camera or charged phone' });
    push({ id: 'walk_shoes', el: 'Άνετα παπούτσια περπατήματος', en: 'Comfortable walking shoes' });
    push({ id: 'powerbank', el: 'Powerbank', en: 'Powerbank' });
  } else if (/(?:\b(?:yoga|pilates|stretch|stretching|meditation|wellness)\b|γιογκα|πιλατες)/.test(text)) {
    effort = 'moderate';
    push({ id: 'activewear', el: 'Άνετα αθλητικά / κολάν', en: 'Comfy activewear / leggings' });
    push({ id: 'mat', el: 'Στρώμα γυμναστικής', en: 'Yoga / exercise mat' });
    push({ id: 'water', el: 'Μπουκάλι νερό', en: 'Water bottle' });
  } else if (/(?:\b(?:run|running|marathon|fitness|gym|workout|crossfit|tennis|padel|football|basketball|volleyball|sports)\b|τρεξιμ|γυμναστικ|μαραθων|ποδοσφαιρ|μπασκετ)/.test(text)) {
    effort = 'moderate';
    push({ id: 'sneakers', el: 'Αθλητικά παπούτσια', en: 'Athletic shoes' });
    push({ id: 'activewear', el: 'Αθλητικό ντύσιμο / κολάν', en: 'Activewear / leggings' });
    push({ id: 'water', el: 'Νερό & πετσέτα', en: 'Water & small towel' });
  } else if (/(?:\b(?:picnic|park)\b|πικνικ|πικ νικ|παρκο)/.test(text)) {
    effort = 'moderate';
    push({ id: 'snacks', el: 'Κάτι να φας / ποτό', en: 'Snacks or drinks' });
    push({ id: 'blanket', el: 'Κουβέρτα / ψάθα', en: 'Picnic blanket' });
  } else if (/(?:\b(?:beach|swim|swimming|sea|island|daytrip|day trip)\b|αποδρασ|παραλι|μπανι|νησι|αιγιν)/.test(text)) {
    effort = 'moderate';
    push({ id: 'comfy_shoes', el: 'Άνετα παπούτσια & σακίδιο', en: 'Comfy shoes & small backpack' });
    push({ id: 'water', el: 'Νερό & γυαλιά ηλίου', en: 'Water & sunglasses' });
  } else if (/(?:\b(?:walk|walking|tour|workshop)\b|βολτα|περιπατ|ξεναγ|εργαστηρ)/.test(text)) {
    effort = 'light';
    push({ id: 'walk_shoes', el: 'Άνετα παπούτσια περπατήματος', en: 'Comfortable walking shoes' });
    push({ id: 'water', el: 'Μπουκάλι νερό', en: 'Water bottle' });
  } else if (/(?:\b(?:salsa|dance|dancing|concert|festival|electronic|techno|live music)\b|χορο|συναυλ)/.test(text)) {
    effort = 'light';
    push({ id: 'standing_shoes', el: 'Άνετα παπούτσια', en: 'Comfortable shoes' });
    if (event.isPaid) {
      push({ id: 'ticket', el: 'Εισιτήριο στο κινητό', en: 'Ticket on phone' });
    }
  } else {
    effort = 'light';
    push({ id: 'casual', el: 'Χωρίς ειδικό εξοπλισμό', en: 'No special gear needed' });
  }

  // Weather-aware dynamic prop additions
  let weatherPrepPenalty = 0;
  if (hour && setting !== 'indoor') {
    if (isWet(hour)) {
      push({ id: 'rain_gear', el: 'Ομπρέλα ή αδιάβροχο', en: 'Umbrella or rain jacket' });
      weatherPrepPenalty += 10;
    }
    if (hour.feelsC <= 13) {
      push({ id: 'warm_jacket', el: 'Ζεστό πανωφόρι', en: 'Warm jacket' });
      weatherPrepPenalty += 6;
    } else if (hour.tempC >= 28 && hour.isDay) {
      push({ id: 'sun_care', el: 'Αντηλιακό & καπέλο', en: 'Sunscreen & hat' });
      weatherPrepPenalty += 5;
    }
  } else if (hour && isWet(hour)) {
    push({ id: 'umbrella', el: 'Ομπρέλα για τη διαδρομή', en: 'Umbrella for the trip' });
    weatherPrepPenalty += 4;
  }

  const baseScore = effort === 'light' ? 95 : effort === 'moderate' ? 68 : 38;
  return {
    effort,
    easeScore: clamp(baseScore - weatherPrepPenalty),
    items: items.slice(0, 4),
  };
}

const PRIORITY_WEIGHTS: Record<
  ComparePriority,
  { weather: number; commute: number; prep: number; crowd: number; cost: number }
> = {
  balanced: { weather: 0.28, commute: 0.28, prep: 0.18, crowd: 0.14, cost: 0.12 },
  commute: { weather: 0.14, commute: 0.54, prep: 0.12, crowd: 0.1, cost: 0.1 },
  weather: { weather: 0.54, commute: 0.16, prep: 0.12, crowd: 0.1, cost: 0.08 },
  prep: { weather: 0.16, commute: 0.16, prep: 0.5, crowd: 0.1, cost: 0.08 },
  cost: { weather: 0.16, commute: 0.16, prep: 0.14, crowd: 0.1, cost: 0.44 },
};

function computeCostScore(totalMidEur: number): number {
  if (totalMidEur <= 4) return 100;
  if (totalMidEur <= 9) return 90;
  if (totalMidEur <= 16) return 76;
  if (totalMidEur <= 26) return 58;
  if (totalMidEur <= 42) return 42;
  return 24;
}

function bestIdsBy(
  items: ComparedEventMetrics[],
  getter: (item: ComparedEventMetrics) => number,
): Set<string> {
  const active = items.filter((i) => !i.cancelled);
  if (active.length < 2) return new Set();
  const max = Math.max(...active.map(getter));
  const min = Math.min(...active.map(getter));
  // Only highlight winners when there is a meaningful difference between options.
  if (max - min < 3) return new Set();
  return new Set(active.filter((i) => getter(i) === max).map((i) => i.event.id));
}

export interface CompareOptions {
  origin?: { lat: number; lng: number } | null;
  users?: User[];
  selfUserId?: string | null;
}

/**
 * Evaluates and ranks 2–4 events across live weather, commute/traffic,
 * required gear/prep, real outing cost, and attendance momentum.
 */
export function buildEventComparison(
  inputs: CompareEventInput[],
  priority: ComparePriority = 'balanced',
  options: CompareOptions = {},
): ComparisonSummary {
  const weights = PRIORITY_WEIGHTS[priority];

  const items: ComparedEventMetrics[] = inputs.map(({ event, forecast, travel, groups, originForecast }) => {
    const cancelled = !isLiveCatalogEvent(event);
    const setting = eventSetting(event);
    const { start, end, durationHours } = eventRange(event);
    const hour = start && end ? worstHourBetween(forecast, start, end) : null;
    const attendance = eventAttendance(event, groups);
    const firstLeave = travel && start ? leaveBy(start, travel.minutes) : null;
    const originHour = firstLeave ? forecastAt(originForecast ?? null, firstLeave) : null;
    const leaveAt = travel && start ? rainAdjustedLeaveBy(start, travel, hour, originHour) : null;
    const departTime = leaveAt ?? (start ? new Date(start.getTime() - 30 * 60_000) : new Date());
    const trafficFactor = travel ? travel.trafficFactor : typicalTrafficFactor(departTime);
    const traffic = trafficLevel(trafficFactor);

    const readiness = start
      ? computeEventReadiness({
          cancelled,
          setting,
          hour,
          originHour,
          travel,
          attendance,
          start,
        })
      : null;

    const weatherScore = readiness?.factors.find((f) => f.id === 'weather')?.score ?? (cancelled ? 0 : 76);
    const baseAccess = readiness?.factors.find((f) => f.id === 'access')?.score ?? (cancelled ? 0 : 74);
    // Differentiate shorter vs longer trips sharply when real travel time is known.
    const commuteScore = cancelled
      ? 0
      : travel
        ? clamp(
            travel.mode === 'walk'
              ? 98 - Math.min(20, travel.minutes * 0.6)
              : 96 - travel.minutes * 1.15 - (traffic === 'heavy' ? 14 : traffic === 'moderate' ? 5 : 0),
          )
        : baseAccess;

    const prep = inferEventPrepProfile(event, setting, hour);
    const prepScore = cancelled ? 0 : prep.easeScore;

    const rawCrowd = readiness?.factors.find((f) => f.id === 'attendance')?.score ?? (cancelled ? 0 : 60);
    const soldOutPenalty = attendance.seatsLeft !== null && attendance.seatsLeft <= 0 ? 35 : 0;
    const crowdScore = cancelled ? 0 : clamp(rawCrowd - soldOutPenalty);

    const priceEur = event.isPaid ? Math.max(0, Number(event.price) || 0) : 0;
    const outingCost = estimateOutingCost({
      event,
      travel,
      origin: options.origin ?? null,
      start,
      groups,
      users: options.users ?? [],
      selfUserId: options.selfUserId ?? null,
    });
    const costScore = cancelled ? 0 : computeCostScore(outingCost.totalMid);

    const overall = cancelled
      ? 0
      : clamp(
          weatherScore * weights.weather +
            commuteScore * weights.commute +
            prepScore * weights.prep +
            crowdScore * weights.crowd +
            costScore * weights.cost,
        );

    return {
      event,
      cancelled,
      setting,
      start,
      end,
      durationHours,
      hour,
      travel,
      leaveAt,
      traffic,
      prep,
      attendance,
      priceEur,
      outingCost,
      scores: {
        weather: weatherScore,
        commute: commuteScore,
        prep: prepScore,
        crowd: crowdScore,
        cost: costScore,
        overall,
      },
      isWinner: false,
      reasons: [],
    };
  });

  // Schedule overlap detection
  const overlapIds = new Set<string>();
  for (let i = 0; i < items.length; i += 1) {
    for (let j = i + 1; j < items.length; j += 1) {
      if (eventsOverlap(items[i].event, items[j].event)) {
        overlapIds.add(items[i].event.id);
        overlapIds.add(items[j].event.id);
      }
    }
  }
  const uniqueDates = new Set(items.map((i) => i.event.date));

  const best = {
    weather: bestIdsBy(items, (i) => i.scores.weather),
    commute: bestIdsBy(items, (i) => i.scores.commute),
    prep: bestIdsBy(items, (i) => i.scores.prep),
    cost: bestIdsBy(items, (i) => i.scores.cost),
    crowd: bestIdsBy(items, (i) => i.scores.crowd),
  };

  // Pick overall winner
  const liveItems = items.filter((i) => !i.cancelled);
  let winnerId: string | null = null;
  if (liveItems.length > 0) {
    const sorted = [...liveItems].sort((a, b) => b.scores.overall - a.scores.overall);
    winnerId = sorted[0].event.id;
    const winner = items.find((i) => i.event.id === winnerId);
    const runnerUp = sorted[1];

    if (winner) {
      winner.isWinner = true;
      if (best.commute.has(winner.event.id)) {
        if (winner.travel && runnerUp?.travel && runnerUp.travel.minutes - winner.travel.minutes >= 4) {
          const diff = runnerUp.travel.minutes - winner.travel.minutes;
          winner.reasons.push({
            el: `${diff}′ πιο γρήγορη πρόσβαση`,
            en: `${diff}m faster to reach`,
          });
        } else {
          winner.reasons.push({
            el: winner.traffic === 'light' ? 'Ελεύθεροι δρόμοι' : 'Καλύτερη πρόσβαση',
            en: winner.traffic === 'light' ? 'Clearer roads' : 'Easier commute',
          });
        }
      }
      if (best.prep.has(winner.event.id)) {
        winner.reasons.push({
          el: winner.prep.effort === 'light' ? 'Χωρίς ειδικό εξοπλισμό' : 'Ελαφρύτερη προετοιμασία',
          en: winner.prep.effort === 'light' ? 'No special gear' : 'Lighter prep',
        });
      }
      if (best.weather.has(winner.event.id)) {
        winner.reasons.push({
          el: winner.setting === 'indoor' ? 'Προστατευμένος χώρος' : 'Καλύτερος καιρός',
          en: winner.setting === 'indoor' ? 'Indoor shelter' : 'Better weather',
        });
      }
      if (best.cost.has(winner.event.id)) {
        const rangeEl = formatEuroRange(winner.outingCost.totalMin, winner.outingCost.totalMax, true);
        const rangeEn = formatEuroRange(winner.outingCost.totalMin, winner.outingCost.totalMax, false);
        winner.reasons.push({
          el: `Χαμηλότερο κόστος (${rangeEl})`,
          en: `Lower real cost (${rangeEn})`,
        });
      }
      if (winner.reasons.length === 0) {
        winner.reasons.push({
          el: 'Καλύτερη συνολική ισορροπία',
          en: 'Best overall balance',
        });
      }
      winner.reasons = winner.reasons.slice(0, 3);
    }
  }

  return {
    items,
    winnerId,
    schedule: {
      hasOverlap: overlapIds.size > 0,
      sameDay: items.length > 1 && uniqueDates.size === 1,
      overlapIds,
    },
    best,
  };
}
