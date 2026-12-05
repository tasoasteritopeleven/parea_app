import { getEventDateRange } from '../eventCalendarExport';
import { isLiveCatalogEvent } from '../eventDisplay';
import type { Event, Group } from '../../types';
import { isWet } from './advice';
import { eventAttendance } from './attendance';
import { MAX_COMPARE_EVENTS } from './compare';
import { eventSetting, type EventSetting } from './setting';
import type { WeatherHour } from './weather';

export type PlanBTrigger = 'cancelled' | 'weather' | 'proactive';

export interface BackupEventSuggestion {
  event: Event;
  setting: EventSetting;
  distanceKm: number | null;
  sameDay: boolean;
  sameTimeSlot: boolean;
  seatsLeft: number | null;
  reasonEl: string;
  reasonEn: string;
  score: number;
}

export interface PlanBCompareContext {
  anchorEvent: Event;
  trigger: PlanBTrigger;
  rainChance?: number | null;
  backups: BackupEventSuggestion[];
  onBackToOriginal?: () => void;
}

const normalize = (value: string): string =>
  value
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase();

function geoDistanceKm(a: { lat: number; lng: number }, b: { lat: number; lng: number }): number {
  const R = 6371;
  const dLat = ((b.lat - a.lat) * Math.PI) / 180;
  const dLng = ((b.lng - a.lng) * Math.PI) / 180;
  const x =
    Math.sin(dLat / 2) ** 2 +
    Math.cos((a.lat * Math.PI) / 180) *
      Math.cos((b.lat * Math.PI) / 180) *
      Math.sin(dLng / 2) ** 2;
  return 2 * R * Math.asin(Math.min(1, Math.sqrt(x)));
}

/**
 * Determines whether an event should automatically launch Plan B comparison
 * because it was cancelled or faces rain/storm risk in an exposed venue.
 */
export function detectPlanBTrigger(opts: {
  event: Event;
  setting: EventSetting;
  hour?: WeatherHour | null;
  weatherRisk?: boolean;
}): 'cancelled' | 'weather' | null {
  if (!isLiveCatalogEvent(opts.event)) return 'cancelled';
  if (opts.weatherRisk) return 'weather';
  if (opts.setting !== 'indoor' && isWet(opts.hour)) return 'weather';
  return null;
}

/**
 * Finds the top 2–3 real, weather-safe backup events from the live catalog
 * when the current event is cancelled, faces rain/weather risk, or the group
 * wants an instant Plan B ready. Prioritizes indoor venues, same day & time
 * window, and proximity to the original spot or the user.
 */
export function findBackupEvents(opts: {
  anchor: Event;
  allEvents: Event[];
  groups: Group[];
  origin?: { lat: number; lng: number } | null;
  limit?: number;
}): BackupEventSuggestion[] {
  const { anchor, allEvents, groups, origin = null, limit = 3 } = opts;
  const anchorRange = getEventDateRange(anchor);
  const anchorStartMs = anchorRange?.start?.getTime() ?? null;
  const anchorEndMs = anchorRange?.end?.getTime() ?? null;
  const anchorCoords =
    typeof anchor.lat === 'number' && typeof anchor.lng === 'number'
      ? { lat: anchor.lat, lng: anchor.lng }
      : null;
  const anchorArea = normalize(anchor.locationArea || '');
  const anchorCat = normalize(anchor.category || '');
  const nowMs = Date.now();

  const scored: BackupEventSuggestion[] = [];

  for (const candidate of allEvents) {
    if (candidate.id === anchor.id) continue;
    if (!isLiveCatalogEvent(candidate)) continue;

    const setting = eventSetting(candidate);
    if (setting === 'online') continue;

    const range = getEventDateRange(candidate);
    if (range?.start && range.start.getTime() < nowMs - 30 * 60_000) continue;

    const attendance = eventAttendance(candidate, groups);
    if (attendance.seatsLeft !== null && attendance.seatsLeft <= 0) continue;

    const candCoords =
      typeof candidate.lat === 'number' && typeof candidate.lng === 'number'
        ? { lat: candidate.lat, lng: candidate.lng }
        : null;
    const distanceKm =
      anchorCoords && candCoords
        ? Math.round(geoDistanceKm(anchorCoords, candCoords) * 10) / 10
        : null;
    const userDistanceKm =
      origin && candCoords
        ? Math.round(geoDistanceKm(origin, candCoords) * 10) / 10
        : null;

    const sameDay = Boolean(anchor.date && candidate.date === anchor.date);
    const candStartMs = range?.start?.getTime() ?? null;
    const candEndMs = range?.end?.getTime() ?? null;
    const hourDiff =
      anchorStartMs !== null && candStartMs !== null
        ? Math.abs(candStartMs - anchorStartMs) / 3_600_000
        : Infinity;
    const overlapsTime =
      anchorStartMs !== null &&
      anchorEndMs !== null &&
      candStartMs !== null &&
      candEndMs !== null &&
      anchorStartMs < candEndMs &&
      candStartMs < anchorEndMs;
    const sameTimeSlot = sameDay && (overlapsTime || hourDiff <= 2.5);

    const dayDiff =
      anchorStartMs !== null && candStartMs !== null
        ? Math.abs(candStartMs - anchorStartMs) / 86_400_000
        : 7;

    let score = 0;

    // 1. Weather-safe indoor preference (core goal of Plan B)
    if (setting === 'indoor') score += 48;
    else if (setting === 'unknown') score += 18;
    else score += 4;

    // 2. Schedule alignment — strongly prioritize same day & same time window
    if (sameTimeSlot) score += 52;
    else if (sameDay) score += 32;
    else if (dayDiff <= 2) score += 16;
    else if (dayDiff <= 7) score += 8;

    // 3. Geographic proximity (relative to original venue and optionally user)
    const sameArea = anchorArea.length > 2 && normalize(candidate.locationArea || '') === anchorArea;
    const bestDist =
      distanceKm !== null && userDistanceKm !== null
        ? Math.min(distanceKm, userDistanceKm)
        : (distanceKm ?? userDistanceKm);
    if (sameArea || (bestDist !== null && bestDist <= 3.5)) score += 22;
    else if (bestDist !== null && bestDist <= 8) score += 12;
    else if (bestDist !== null && bestDist <= 15) score += 5;

    // 4. Category affinity
    if (anchorCat && normalize(candidate.category || '') === anchorCat) {
      score += 10;
    }

    // 5. Open seats & active momentum
    if (attendance.going > 0) score += 4;

    // Build clear, truthful 1-line reason
    const partsEl: string[] = [];
    const partsEn: string[] = [];

    if (setting === 'indoor') {
      partsEl.push('Κλειστός χώρος');
      partsEn.push('Indoor venue');
    } else {
      partsEl.push('Εναλλακτική');
      partsEn.push('Backup');
    }

    if (sameTimeSlot) {
      partsEl.push('ίδια μέρα & ώρα');
      partsEn.push('same day & time');
    } else if (sameDay) {
      partsEl.push('ίδια μέρα');
      partsEn.push('same day');
    }

    const displayDist = userDistanceKm ?? distanceKm;
    if (displayDist !== null) {
      partsEl.push(`${displayDist.toFixed(1)} km`);
      partsEn.push(`${displayDist.toFixed(1)} km`);
    } else if (sameArea) {
      partsEl.push('ίδια περιοχή');
      partsEn.push('same area');
    }

    scored.push({
      event: candidate,
      setting,
      distanceKm: displayDist,
      sameDay,
      sameTimeSlot,
      seatsLeft: attendance.seatsLeft,
      reasonEl: partsEl.join(' · '),
      reasonEn: partsEn.join(' · '),
      score,
    });
  }

  return scored
    .sort((a, b) => b.score - a.score)
    .slice(0, limit);
}

/**
 * Selects the ordered event list to populate the side-by-side comparison matrix
 * when Plan B triggers.
 * - For cancelled events with 2+ backups: compares the 2–3 live backups directly.
 * - For weather risk / proactive: compares the original event alongside the top
 *   2–3 alternatives (up to MAX_COMPARE_EVENTS = 4) so users see the contrast clearly.
 */
export function selectPlanBCompareEvents(
  anchor: Event,
  backups: BackupEventSuggestion[],
  trigger: PlanBTrigger,
): Event[] {
  const topBackups = backups.slice(0, Math.min(3, MAX_COMPARE_EVENTS - 1)).map((b) => b.event);
  if (trigger === 'cancelled' && topBackups.length >= 2) {
    return topBackups;
  }
  return [anchor, ...topBackups].slice(0, MAX_COMPARE_EVENTS);
}

/**
 * Formats a clear, 1-tap group-chat poll proposing to switch to a single Plan B event.
 */
export function formatBackupSwitchPoll(opts: {
  originalTitle: string;
  backup: BackupEventSuggestion;
  trigger: PlanBTrigger;
  whenLabel: string;
  isGreek: boolean;
}): { body: string; question: string; options: string[] } {
  const { originalTitle, backup, trigger, whenLabel, isGreek } = opts;

  const introEl =
    trigger === 'cancelled'
      ? `Επειδή το «${originalTitle}» ακυρώθηκε, προτείνω Πλάνο Β:`
      : trigger === 'weather'
        ? `Λόγω καιρού στο «${originalTitle}», προτείνω αλλαγή σε Πλάνο Β:`
        : `Πρόταση για έτοιμο Πλάνο Β αντί για «${originalTitle}»:`;

  const introEn =
    trigger === 'cancelled'
      ? `Since “${originalTitle}” was cancelled, let’s switch to Plan B:`
      : trigger === 'weather'
        ? `Because of weather for “${originalTitle}”, how about switching to Plan B:`
        : `Backup Plan B suggestion instead of “${originalTitle}”:`;

  const area = (backup.event.locationArea || (isGreek ? 'Αθήνα' : 'Athens')).replace(/,\s*(Athens|Αθήνα)$/i, '');
  const detailLine = isGreek
    ? `→ ${backup.event.title} (${whenLabel} · ${area} · ${backup.reasonEl})`
    : `→ ${backup.event.title} (${whenLabel} · ${area} · ${backup.reasonEn})`;

  const question = isGreek
    ? `Αλλαγή πλάνου: «${backup.event.title}»;`
    : `Change of plan: “${backup.event.title}”?`;

  const options = isGreek
    ? ['Ναι, πάμε στο Πλάνο Β', 'Μένουμε στο αρχικό πλάνο', 'Το βλέπουμε λίγο πριν']
    : ['Yes, switch to Plan B', 'Stick with original plan', 'Decide closer to start'];

  return {
    body: `${isGreek ? introEl : introEn}\n${detailLine}`,
    question,
    options,
  };
}

/**
 * Formats a multi-option «Αλλαγή πλάνου» group-chat poll listing the 2–3 compared
 * alternatives so the group can vote on the replacement in 1 tap.
 */
export function formatPlanBComparisonPoll(opts: {
  originalTitle: string;
  backups: BackupEventSuggestion[];
  trigger: PlanBTrigger;
  rainChance?: number | null;
  formatWhen: (event: Event) => string;
  isGreek: boolean;
}): { body: string; question: string; options: string[] } {
  const { originalTitle, backups, trigger, rainChance, formatWhen, isGreek } = opts;
  const picks = backups.slice(0, 3);

  const introEl =
    trigger === 'cancelled'
      ? `Το «${originalTitle}» ακυρώθηκε — ψηφίζουμε αλλαγή πλάνου:`
      : trigger === 'weather'
        ? `Βροχή${typeof rainChance === 'number' ? ` (${rainChance}%)` : ''} στο «${originalTitle}» — ψηφίζουμε αλλαγή πλάνου:`
        : `Εναλλακτικές «Πλάνο Β» αντί για «${originalTitle}»:`;

  const introEn =
    trigger === 'cancelled'
      ? `“${originalTitle}” was cancelled — let’s vote on a backup plan:`
      : trigger === 'weather'
        ? `Rain${typeof rainChance === 'number' ? ` (${rainChance}%)` : ''} forecast for “${originalTitle}” — vote on a backup plan:`
        : `Plan B alternatives instead of “${originalTitle}”:`;

  const summaryLines = picks.map((b, i) => {
    const area = (b.event.locationArea || (isGreek ? 'Αθήνα' : 'Athens')).replace(/,\s*(Athens|Αθήνα)$/i, '');
    const when = formatWhen(b.event);
    const reason = isGreek ? b.reasonEl : b.reasonEn;
    return `${i + 1}. ${b.event.title} (${when} · ${area} · ${reason})`;
  });

  const question = isGreek
    ? `Αλλαγή πλάνου; (αντί για «${originalTitle}»)`
    : `Change of plan? (instead of “${originalTitle}”)`;

  const altOptions = picks.map((b) => {
    const area = (b.event.locationArea || '').replace(/,\s*(Athens|Αθήνα)$/i, '').trim();
    const time = b.event.time ? ` · ${b.event.time}` : '';
    return area ? `${b.event.title}${time} (${area})` : `${b.event.title}${time}`;
  });

  const fallbackOption =
    trigger === 'cancelled'
      ? isGreek
        ? 'Αναβολή για άλλη μέρα'
        : 'Reschedule for another day'
      : isGreek
        ? 'Μένουμε στο αρχικό πλάνο'
        : 'Stick with original plan';

  return {
    body: `${isGreek ? introEl : introEn}\n${summaryLines.join('\n')}`,
    question,
    options: [...altOptions, fallbackOption],
  };
}

