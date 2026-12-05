import {
  downloadIcsBlob,
  escapeIcsText,
  formatGoogleCalendarDate,
  getEventDateRange,
} from '../eventCalendarExport';
import { isLiveCatalogEvent } from '../eventDisplay';
import { haversineKm } from '../haversine';
import { parseDurationHours } from '../miniOutings';
import type { Event } from '../../types';
import { isWet, rainDelayMinutes } from './advice';
import { inferEventPrepProfile, type PrepItem } from './compare';
import { estimateComboOutingCost } from './outingCost';
import { eventSetting, type EventSetting } from './setting';
import {
  estimateTravel,
  trafficLevel,
  typicalTrafficFactor,
  type TrafficLevel,
  type TravelEstimate,
} from './traffic';
import { worstHourBetween, type Forecast, type WeatherHour } from './weather';

export type ComboLegStatus = 'comfortable' | 'snug' | 'tight' | 'overlap' | 'next_day';

export interface ComboEventStop {
  event: Event;
  cancelled: boolean;
  setting: EventSetting;
  start: Date;
  end: Date;
  durationHours: number;
  hour: WeatherHour | null;
  priceEur: number;
  prepItems: PrepItem[];
  prepEffort: 'light' | 'moderate' | 'specialized';
  isAthletic: boolean;
}

export interface ComboTransitionLeg {
  fromEventId: string;
  toEventId: string;
  sameDay: boolean;
  daysApart: number;
  /** Minutes between prev.end and next.start (negative means overlap). */
  gapMinutes: number;
  overlapMinutes: number;
  travel: TravelEstimate | null;
  rainExtraMinutes: number;
  bufferMinutes: number;
  effectiveTransitMinutes: number;
  traffic: TrafficLevel;
  /** Recommended exact time to leave the previous event to arrive comfortably on time. */
  leaveFirstAt: Date | null;
  /** >0 when user needs to leave the first event before its scheduled end. */
  leaveEarlyMinutes: number;
  /** Free break minutes between finishing event A and needing to depart for event B. */
  spareMinutes: number;
  status: ComboLegStatus;
  /** Suggests clothing/footwear change when combining athletic/outdoor with social/cultural events. */
  gearChangeHint: { el: string; en: string; tight: boolean } | null;
  directionsHref: string | null;
}

export interface DayComboPlan {
  stops: ComboEventStop[];
  legs: ComboTransitionLeg[];
  overallStatus: ComboLegStatus;
  sameDayAll: boolean;
  totalTransitMinutes: number;
  totalTransitKm: number;
  combinedCostEur: number;
  estimatedTotalMinEur: number;
  estimatedTotalMaxEur: number;
  daySpanStart: Date | null;
  daySpanEnd: Date | null;
  combinedGear: PrepItem[];
  headlineEl: string;
  headlineEn: string;
  detailEl: string;
  detailEn: string;
}

export interface CombinableEventCandidate {
  event: Event;
  direction: 'before' | 'after';
  gapMinutes: number;
  km: number | null;
  approxTravelMinutes: number | null;
}

export interface ComboStopInput {
  event: Event;
  forecast: Forecast | null;
}

const normalize = (s: string) =>
  s
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase();

function isAthleticOrOutdoorActive(event: Event): boolean {
  const blob = normalize([event.category, event.title, ...(event.tags ?? [])].filter(Boolean).join(' '));
  return /\b(hiking|hike|trail|mountain|climb|boulder|cycling|bike|yoga|pilates|run|running|marathon|fitness|gym|workout|sports|beach|swim|πεζοπορ|γιογκα|πιλατες|τρεξιμ|γυμναστικ|ποδηλατ|παραλι|μαραθων)/.test(
    blob,
  );
}

function isSocialOrCultural(event: Event): boolean {
  const blob = normalize([event.category, event.title, ...(event.tags ?? [])].filter(Boolean).join(' '));
  return /\b(theater|theatre|dance|opera|ballet|orchestra|classical|wine|stand-up|comedy|museum|cinema|salsa|concert|networking|board|escape|θεατρ|μουσει|σινεμ|κρασ|χορο|μουσικ)/.test(
    blob,
  );
}

function coordsOf(event: Event): { lat: number; lng: number } | null {
  return typeof event.lat === 'number' && typeof event.lng === 'number'
    ? { lat: event.lat, lng: event.lng }
    : null;
}

function calendarDaysBetween(aDate: string, bDate: string): number {
  const a = new Date(`${aDate}T12:00:00`);
  const b = new Date(`${bDate}T12:00:00`);
  if (Number.isNaN(a.getTime()) || Number.isNaN(b.getTime())) return 0;
  return Math.max(0, Math.round((b.getTime() - a.getTime()) / 86_400_000));
}

function formatHm(d: Date): string {
  return `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;
}

/**
 * Formats minutes into a concise bilingual duration string (e.g. `45′`, `1ώ 20′`, `1h 20m`).
 */
export function formatCompactMinutes(minutes: number, isGreek: boolean): string {
  const abs = Math.max(0, Math.round(minutes));
  if (abs < 60) return isGreek ? `${abs}′` : `${abs}m`;
  const h = Math.floor(abs / 60);
  const m = abs % 60;
  if (m === 0) return isGreek ? `${h}ώ` : `${h}h`;
  return isGreek ? `${h}ώ ${m}′` : `${h}h ${m}m`;
}

/**
 * Builds a complete chronological Day Combo Plan across 2–4 events, computing
 * venue-to-venue travel time, traffic level, rain cushion, exact departure time
 * from each event, free break gap, gear-change alerts, and unified packing list.
 */
export function buildDayComboPlan(
  inputs: ComboStopInput[],
  liveLegTravels: Array<TravelEstimate | null> = [],
): DayComboPlan {
  const stops: ComboEventStop[] = inputs
    .map(({ event, forecast }) => {
      const durationHours = parseDurationHours(event.duration);
      const range = getEventDateRange(event);
      const start = range?.start ?? null;
      if (!start) return null;
      const end = range?.end ?? new Date(start.getTime() + durationHours * 3_600_000);
      const setting = eventSetting(event);
      const hour = worstHourBetween(forecast, start, end);
      const prep = inferEventPrepProfile(event, setting, hour);
      return {
        event,
        cancelled: !isLiveCatalogEvent(event),
        setting,
        start,
        end,
        durationHours,
        hour,
        priceEur: event.isPaid ? Math.max(0, Number(event.price) || 0) : 0,
        prepItems: prep.items,
        prepEffort: prep.effort,
        isAthletic: isAthleticOrOutdoorActive(event),
      };
    })
    .filter((x): x is ComboEventStop => Boolean(x))
    .sort((a, b) => a.start.getTime() - b.start.getTime());

  const legs: ComboTransitionLeg[] = [];
  for (let i = 0; i < stops.length - 1; i += 1) {
    const prev = stops[i];
    const next = stops[i + 1];
    const sameDay = prev.event.date === next.event.date;
    const daysApart = sameDay ? 0 : calendarDaysBetween(prev.event.date, next.event.date);
    const gapMinutes = Math.round((next.start.getTime() - prev.end.getTime()) / 60_000);
    const overlapMinutes = gapMinutes < 0 ? Math.abs(gapMinutes) : 0;

    const fromCoords = coordsOf(prev.event);
    const toCoords = coordsOf(next.event);
    const travel =
      liveLegTravels[i] ??
      (fromCoords && toCoords ? estimateTravel(fromCoords, toCoords, next.start) : null);

    const wetLeg = isWet(prev.hour) || isWet(next.hour);
    const rainExtraMinutes = sameDay ? rainDelayMinutes(travel, wetLeg) : 0;
    const bufferMinutes = !sameDay
      ? 0
      : travel?.mode === 'walk' && travel.minutes <= 12
        ? 5
        : 10;
    const effectiveTransitMinutes = travel ? travel.minutes + rainExtraMinutes : 0;

    const departSample = sameDay
      ? new Date(next.start.getTime() - (effectiveTransitMinutes + bufferMinutes) * 60_000)
      : next.start;
    const trafficFactor = travel ? travel.trafficFactor : typicalTrafficFactor(departSample);
    const traffic = trafficLevel(trafficFactor);

    const leaveFirstAt =
      sameDay && travel
        ? new Date(next.start.getTime() - (effectiveTransitMinutes + bufferMinutes) * 60_000)
        : sameDay
          ? new Date(next.start.getTime() - bufferMinutes * 60_000)
          : null;

    const leaveEarlyMinutes =
      sameDay && leaveFirstAt ? Math.max(0, Math.round((prev.end.getTime() - leaveFirstAt.getTime()) / 60_000)) : 0;
    const spareMinutes =
      sameDay && leaveFirstAt ? Math.max(0, Math.round((leaveFirstAt.getTime() - prev.end.getTime()) / 60_000)) : 0;

    let status: ComboLegStatus;
    if (!sameDay) {
      status = 'next_day';
    } else if (gapMinutes < 0) {
      status = 'overlap';
    } else if (leaveEarlyMinutes > 0) {
      status = 'tight';
    } else if (spareMinutes < 20) {
      status = 'snug';
    } else {
      status = 'comfortable';
    }

    const needsClothesSwitch =
      sameDay &&
      ((prev.isAthletic && isSocialOrCultural(next.event)) ||
        (isSocialOrCultural(prev.event) && next.isAthletic));
    const gearChangeHint = needsClothesSwitch
      ? {
          el:
            spareMinutes < 45
              ? 'Διαφορετικό dress code — οριακός χρόνος για αλλαγή ρούχων/παπουτσιών.'
              : 'Διαφορετικό ύφος εκδηλώσεων — υπολόγισε αλλαγή ρούχων ή έξτρα παπούτσια.',
          en:
            spareMinutes < 45
              ? 'Different dress code — tight window to change clothes or shoes.'
              : 'Different styles — plan a quick outfit or shoe change between stops.',
          tight: spareMinutes < 45,
        }
      : null;

    const directionsHref =
      fromCoords && toCoords
        ? `https://www.google.com/maps/dir/?api=1&origin=${fromCoords.lat},${fromCoords.lng}&destination=${toCoords.lat},${toCoords.lng}&travelmode=${
            travel?.mode === 'walk' ? 'walking' : 'driving'
          }`
        : null;

    legs.push({
      fromEventId: prev.event.id,
      toEventId: next.event.id,
      sameDay,
      daysApart,
      gapMinutes,
      overlapMinutes,
      travel,
      rainExtraMinutes,
      bufferMinutes,
      effectiveTransitMinutes,
      traffic,
      leaveFirstAt,
      leaveEarlyMinutes,
      spareMinutes,
      status,
      gearChangeHint,
      directionsHref,
    });
  }

  const sameDayAll = stops.length >= 2 && legs.every((l) => l.sameDay);
  const sameDayLegs = legs.filter((l) => l.sameDay);

  let overallStatus: ComboLegStatus = 'comfortable';
  if (legs.some((l) => l.status === 'overlap')) {
    overallStatus = 'overlap';
  } else if (legs.some((l) => l.status === 'tight')) {
    overallStatus = 'tight';
  } else if (legs.some((l) => l.status === 'snug')) {
    overallStatus = 'snug';
  } else if (!sameDayAll) {
    overallStatus = 'next_day';
  }

  const totalTransitMinutes = sameDayLegs.reduce((acc, l) => acc + l.effectiveTransitMinutes, 0);
  const totalTransitKm = sameDayLegs.reduce((acc, l) => acc + (l.travel?.km ?? 0), 0);
  const comboCost = estimateComboOutingCost({
    events: stops.map((s) => s.event),
    legTravels: sameDayLegs.map((l) => l.travel),
  });
  const combinedCostEur = comboCost.ticketsTotalEur;

  // Unified packing list across all stops (deduplicated, drops generic "no gear" if specific gear exists)
  const gearMap = new Map<string, PrepItem>();
  for (const stop of stops) {
    for (const item of stop.prepItems) {
      if (!gearMap.has(item.id)) gearMap.set(item.id, item);
    }
  }
  if (gearMap.size > 1 && gearMap.has('casual')) {
    gearMap.delete('casual');
  }
  const combinedGear = [...gearMap.values()];

  let headlineEl = 'Άνετο πλάνο ημέρας';
  let headlineEn = 'Comfortable day plan';
  let detailEl = 'Προλαβαίνεις όλες τις εκδηλώσεις χωρίς βιασύνη.';
  let detailEn = 'You can comfortably make every stop without rushing.';

  if (overallStatus === 'overlap') {
    const clash = legs.find((l) => l.status === 'overlap');
    headlineEl = 'Χρονική σύγκρουση στο πλάνο';
    headlineEn = 'Schedule overlap in plan';
    detailEl = clash
      ? `Επικάλυψη ${formatCompactMinutes(clash.overlapMinutes, true)} — σύγκρινέ τες για να διαλέξεις μία.`
      : 'Οι ώρες συμπίπτουν — σύγκρινέ τες για να διαλέξεις μία.';
    detailEn = clash
      ? `${formatCompactMinutes(clash.overlapMinutes, false)} overlap — switch to Compare to pick one.`
      : 'Times overlap — switch to Compare to pick one.';
  } else if (overallStatus === 'tight') {
    const tightLeg = legs.find((l) => l.status === 'tight');
    headlineEl = 'Οριακή μετάβαση';
    headlineEn = 'Tight transition';
    detailEl =
      tightLeg && tightLeg.leaveFirstAt
        ? `Φύγε ${formatCompactMinutes(tightLeg.leaveEarlyMinutes, true)} νωρίτερα (${formatHm(tightLeg.leaveFirstAt)}) για να φτάσεις στην ώρα σου.`
        : 'Χρειάζεται να φύγεις λίγο νωρίτερα από την προηγούμενη εκδήλωση.';
    detailEn =
      tightLeg && tightLeg.leaveFirstAt
        ? `Leave ${formatCompactMinutes(tightLeg.leaveEarlyMinutes, false)} early (${formatHm(tightLeg.leaveFirstAt)}) to arrive on time.`
        : 'Plan to leave the earlier event slightly ahead of schedule.';
  } else if (overallStatus === 'snug') {
    const snugLeg = legs.find((l) => l.status === 'snug');
    headlineEl = 'Προλαβαίνεις στο όριο';
    headlineEn = 'Doable with little buffer';
    detailEl = snugLeg
      ? `Μόλις ${formatCompactMinutes(snugLeg.spareMinutes, true)} ελεύθερο κενό — ξεκίνα αμέσως μόλις τελειώσει η 1η.`
      : 'Μικρό ενδιάμεσο περιθώριο — ξεκίνα χωρίς καθυστέρηση.';
    detailEn = snugLeg
      ? `Only ${formatCompactMinutes(snugLeg.spareMinutes, false)} spare — head out right as the first wraps up.`
      : 'Small margin between stops — head straight over.';
  } else if (overallStatus === 'next_day') {
    headlineEl = 'Πρόγραμμα σε διαφορετικές μέρες';
    headlineEn = 'Multi-day schedule';
    detailEl = 'Δεν υπάρχει πίεση χρόνου μεταξύ των ημερών — δες αναλυτικά τη σειρά.';
    detailEn = 'Spread across different days — plenty of breathing room between stops.';
  } else if (sameDayLegs.length > 0) {
    const minSpare = Math.min(...sameDayLegs.map((l) => l.spareMinutes));
    detailEl = `Προλαβαίνεις άνετα με τουλάχιστον ${formatCompactMinutes(minSpare, true)} ελεύθερο κενό ενδιάμεσα.`;
    detailEn = `Comfortable pace with at least ${formatCompactMinutes(minSpare, false)} free between stops.`;
  }

  return {
    stops,
    legs,
    overallStatus,
    sameDayAll,
    totalTransitMinutes,
    totalTransitKm,
    combinedCostEur,
    estimatedTotalMinEur: comboCost.totalMin,
    estimatedTotalMaxEur: comboCost.totalMax,
    daySpanStart: stops[0]?.start ?? null,
    daySpanEnd: stops[stops.length - 1]?.end ?? null,
    combinedGear,
    headlineEl,
    headlineEn,
    detailEl,
    detailEn,
  };
}

/**
 * Finds live in-person events on the SAME calendar day as `anchor` that do NOT
 * overlap (minimum 15-minute gap), ranked by shortest distance and cleanest gap
 * so users can build an effortless Day Combo Plan in 1 tap.
 */
export function findCombinableEvents(
  anchor: Event,
  allEvents: Event[],
  excludeIds: Set<string>,
): CombinableEventCandidate[] {
  const anchorRange = getEventDateRange(anchor);
  if (!anchorRange) return [];
  const anchorCoords = coordsOf(anchor);

  const candidates: CombinableEventCandidate[] = [];
  for (const ev of allEvents) {
    if (excludeIds.has(ev.id) || ev.date !== anchor.date) continue;
    if (eventSetting(ev) === 'online' || !isLiveCatalogEvent(ev)) continue;
    const range = getEventDateRange(ev);
    if (!range) continue;

    const afterGap = Math.round((range.start.getTime() - anchorRange.end.getTime()) / 60_000);
    const beforeGap = Math.round((anchorRange.start.getTime() - range.end.getTime()) / 60_000);

    let direction: 'before' | 'after' | null = null;
    let gapMinutes = 0;
    if (afterGap >= 15) {
      direction = 'after';
      gapMinutes = afterGap;
    } else if (beforeGap >= 15) {
      direction = 'before';
      gapMinutes = beforeGap;
    }
    if (!direction) continue;

    const evCoords = coordsOf(ev);
    const km = anchorCoords && evCoords ? haversineKm(anchorCoords.lat, anchorCoords.lng, evCoords.lat, evCoords.lng) : null;
    const est =
      anchorCoords && evCoords
        ? estimateTravel(
            direction === 'after' ? anchorCoords : evCoords,
            direction === 'after' ? evCoords : anchorCoords,
            direction === 'after' ? range.start : anchorRange.start,
          )
        : null;

    candidates.push({
      event: ev,
      direction,
      gapMinutes,
      km,
      approxTravelMinutes: est?.minutes ?? null,
    });
  }

  return candidates.sort((a, b) => {
    // Prefer feasible transitions first, then closest gap to ~90 min + shortest distance
    const aFeasible = a.approxTravelMinutes === null || a.gapMinutes >= a.approxTravelMinutes + 10 ? 0 : 1;
    const bFeasible = b.approxTravelMinutes === null || b.gapMinutes >= b.approxTravelMinutes + 10 ? 0 : 1;
    if (aFeasible !== bFeasible) return aFeasible - bFeasible;
    const aScore = Math.abs(a.gapMinutes - 90) + (a.km ?? 8) * 6;
    const bScore = Math.abs(b.gapMinutes - 90) + (b.km ?? 8) * 6;
    return aScore - bScore;
  });
}

/**
 * Exports all stops in a Day Combo Plan as a single multi-event `.ics` calendar file,
 * including exact departure notes between stops.
 */
export function downloadComboPlanIcs(plan: DayComboPlan, isGreek: boolean): boolean {
  if (plan.stops.length === 0) return false;
  const dtStamp = formatGoogleCalendarDate(new Date());
  const origin = typeof window !== 'undefined' ? window.location.origin : '';

  const vevents = plan.stops.map((stop, idx) => {
    const legOut = plan.legs[idx];
    const notes: string[] = [];
    if (stop.event.description) notes.push(stop.event.description);
    if (legOut && legOut.sameDay && legOut.leaveFirstAt) {
      notes.push(
        isGreek
          ? `Μετάβαση στην επόμενη εκδήλωση: αναχώρηση ${formatHm(legOut.leaveFirstAt)} (~${legOut.effectiveTransitMinutes}′).`
          : `Next stop transit: leave by ${formatHm(legOut.leaveFirstAt)} (~${legOut.effectiveTransitMinutes}m).`,
      );
    }
    const url = `${origin}/events/${stop.event.id}`;
    notes.push(url);
    const location = [stop.event.exactLocation, stop.event.locationArea].filter(Boolean).join(' · ');

    return [
      'BEGIN:VEVENT',
      `UID:combo-${stop.event.id}@parea.app`,
      `DTSTAMP:${dtStamp}`,
      `DTSTART:${formatGoogleCalendarDate(stop.start)}`,
      `DTEND:${formatGoogleCalendarDate(stop.end)}`,
      `SUMMARY:${escapeIcsText(stop.event.title)}`,
      `DESCRIPTION:${escapeIcsText(notes.join('\n\n'))}`,
      `LOCATION:${escapeIcsText(location)}`,
      `URL:${url}`,
      'END:VEVENT',
    ].join('\r\n');
  });

  const content = [
    'BEGIN:VCALENDAR',
    'VERSION:2.0',
    'PRODID:-//Nakamas Day Combo Planner//EN',
    'CALSCALE:GREGORIAN',
    'METHOD:PUBLISH',
    ...vevents,
    'END:VCALENDAR',
  ].join('\r\n');

  const dateTag = plan.stops[0].event.date || 'plan';
  downloadIcsBlob(content, `parea_day_plan_${dateTag}.ics`);
  return true;
}
