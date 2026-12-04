import { getEventDateRange } from '../eventCalendarExport';
import { isLiveCatalogEvent } from '../eventDisplay';
import type { Event, Group } from '../../types';
import { eventAttendance } from './attendance';
import { eventSetting, type EventSetting } from './setting';

export interface BackupEventSuggestion {
  event: Event;
  setting: EventSetting;
  distanceKm: number | null;
  sameDay: boolean;
  seatsLeft: number | null;
  reasonEl: string;
  reasonEn: string;
  score: number;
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
 * Finds the top 2–3 real, weather-safe backup events from the live catalog
 * when the current event is cancelled, faces weather risk, or the group wants
 * an instant Plan B ready. Prioritizes indoor venues, same/nearby day, and proximity.
 */
export function findBackupEvents(opts: {
  anchor: Event;
  allEvents: Event[];
  groups: Group[];
  limit?: number;
}): BackupEventSuggestion[] {
  const { anchor, allEvents, groups, limit = 3 } = opts;
  const anchorRange = getEventDateRange(anchor);
  const anchorStartMs = anchorRange?.start?.getTime() ?? null;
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

    const sameDay = Boolean(anchor.date && candidate.date === anchor.date);
    const dayDiff =
      anchorStartMs !== null && range?.start
        ? Math.abs(range.start.getTime() - anchorStartMs) / 86_400_000
        : 7;

    let score = 0;

    // 1. Weather-safe indoor preference (core goal of Plan B)
    if (setting === 'indoor') score += 48;
    else if (setting === 'unknown') score += 18;
    else score += 4;

    // 2. Schedule alignment
    if (sameDay) score += 30;
    else if (dayDiff <= 2) score += 18;
    else if (dayDiff <= 7) score += 9;

    // 3. Geographic proximity
    const sameArea = anchorArea.length > 2 && normalize(candidate.locationArea || '') === anchorArea;
    if (sameArea || (distanceKm !== null && distanceKm <= 3.5)) score += 20;
    else if (distanceKm !== null && distanceKm <= 8) score += 12;
    else if (distanceKm !== null && distanceKm <= 15) score += 5;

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
      partsEl.push('Ασφαλής εναλλακτική');
      partsEn.push('Backup option');
    }

    if (sameDay) {
      partsEl.push('ίδια μέρα');
      partsEn.push('same day');
    }

    if (distanceKm !== null) {
      partsEl.push(`${distanceKm.toFixed(1)} km`);
      partsEn.push(`${distanceKm.toFixed(1)} km`);
    } else if (sameArea) {
      partsEl.push('ίδια περιοχή');
      partsEn.push('same area');
    }

    scored.push({
      event: candidate,
      setting,
      distanceKm,
      sameDay,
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
 * Formats a clear, 1-tap group-chat poll proposing to switch to the selected Plan B event.
 */
export function formatBackupSwitchPoll(opts: {
  originalTitle: string;
  backup: BackupEventSuggestion;
  trigger: 'weather' | 'cancelled' | 'proactive';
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

  const area = backup.event.locationArea || (isGreek ? 'Αθήνα' : 'Athens');
  const detailLine = isGreek
    ? `→ ${backup.event.title} (${whenLabel} · ${area} · ${backup.reasonEl})`
    : `→ ${backup.event.title} (${whenLabel} · ${area} · ${backup.reasonEn})`;

  const question = isGreek
    ? `Αλλαγή σε Πλάνο Β: «${backup.event.title}»;`
    : `Switch to Plan B: “${backup.event.title}”?`;

  const options = isGreek
    ? ['Ναι, πάμε στο Πλάνο Β', 'Μένουμε στο αρχικό πλάνο', 'Το βλέπουμε λίγο πριν']
    : ['Yes, switch to Plan B', 'Stick with original plan', 'Decide closer to start'];

  return {
    body: `${isGreek ? introEl : introEn}\n${detailLine}`,
    question,
    options,
  };
}
