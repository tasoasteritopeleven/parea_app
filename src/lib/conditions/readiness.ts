import type { EventSetting } from './setting';
import { typicalTrafficFactor, trafficLevel, type TrafficLevel, type TravelEstimate } from './traffic';
import { hourKey, weatherKind, type Forecast, type WeatherDay, type WeatherHour } from './weather';
import { isWet, type Advice } from './advice';
import type { eventAttendance } from './attendance';

export interface ExtendedTip {
  id: string;
  el: string;
  en: string;
}
type EventAttendance = ReturnType<typeof eventAttendance>;

export interface ReadinessFactor {
  id: 'weather' | 'access' | 'attendance';
  score: number; // 0..100
  labelEl: string;
  labelEn: string;
  detailEl: string;
  detailEn: string;
}

export interface EventReadiness {
  overall: number; // 0..100
  band: 'high' | 'moderate' | 'low';
  summaryEl: string;
  summaryEn: string;
  factors: ReadinessFactor[];
}

export interface ReadinessInput {
  cancelled: boolean;
  setting: EventSetting;
  hour: WeatherHour | null;
  originHour: WeatherHour | null;
  travel: TravelEstimate | null;
  attendance: EventAttendance;
  start: Date;
}

const clamp = (n: number, min = 0, max = 100) => Math.max(min, Math.min(max, Math.round(n)));

/**
 * Transparent, real-data readiness breakdown combining live weather, road/access
 * conditions, and live group attendance momentum. Never fabricates readings:
 * missing inputs stay neutral and state why.
 */
export function computeEventReadiness(input: ReadinessInput): EventReadiness {
  const { cancelled, setting, hour, originHour, travel, attendance, start } = input;

  if (cancelled) {
    return {
      overall: 0,
      band: 'low',
      summaryEl: 'Η εκδήλωση ακυρώθηκε — δες παρακάτω τις βέλτιστες εναλλακτικές ημερομηνίες.',
      summaryEn: 'This event was cancelled — see the best alternative dates below.',
      factors: [
        {
          id: 'weather',
          score: 0,
          labelEl: 'Καιρός',
          labelEn: 'Weather',
          detailEl: 'Ακυρωμένη',
          detailEn: 'Cancelled',
        },
        {
          id: 'access',
          score: 0,
          labelEl: 'Πρόσβαση',
          labelEn: 'Access',
          detailEl: 'Ακυρωμένη',
          detailEn: 'Cancelled',
        },
        {
          id: 'attendance',
          score: 0,
          labelEl: 'Συμμετοχή',
          labelEn: 'Attendance',
          detailEl: `${attendance.going} άτομα`,
          detailEn: `${attendance.going} people`,
        },
      ],
    };
  }

  // 1. Weather score
  let weatherScore = 78;
  let weatherDetailEl = 'Αναμονή πρόγνωσης';
  let weatherDetailEn = 'Forecast pending';
  if (hour) {
    const kind = weatherKind(hour.code);
    const rainPenalty =
      setting === 'outdoor'
        ? hour.rainChance * 0.72 + (hour.rainMm >= 4 ? 18 : hour.rainMm >= 1 ? 8 : 0)
        : setting === 'unknown'
          ? hour.rainChance * 0.45
          : hour.rainChance * 0.22;
    const stormPenalty = kind === 'storm' ? (setting === 'outdoor' ? 35 : 18) : 0;
    const windPenalty =
      setting === 'outdoor'
        ? hour.windKmh >= 45
          ? 28
          : hour.windKmh >= 30
            ? 12
            : 0
        : hour.windKmh >= 50
          ? 10
          : 0;
    const thermalPenalty =
      setting !== 'indoor'
        ? hour.feelsC <= 5
          ? 16
          : hour.feelsC <= 9
            ? 7
            : hour.feelsC >= 35
              ? 18
              : 0
        : 0;
    const originRainPenalty =
      originHour && isWet(originHour) && !isWet(hour) ? 10 : 0;
    weatherScore = clamp(100 - rainPenalty - stormPenalty - windPenalty - thermalPenalty - originRainPenalty);
    weatherDetailEl = `${hour.tempC}°C · βροχή ${hour.rainChance}%`;
    weatherDetailEn = `${hour.tempC}°C · rain ${hour.rainChance}%`;
  }

  // 2. Access & traffic score
  const departTime = new Date(start.getTime() - (travel ? travel.minutes + 10 : 30) * 60_000);
  const factor = travel ? travel.trafficFactor : typicalTrafficFactor(departTime);
  const level = trafficLevel(factor);
  let accessScore = level === 'light' ? 92 : level === 'moderate' ? 74 : 52;
  if (travel) {
    if (travel.mode === 'walk') {
      accessScore = isWet(originHour) || isWet(hour) ? 72 : 96;
    } else if (travel.minutes > 45) {
      accessScore = clamp(accessScore - 15);
    } else if (travel.minutes > 30) {
      accessScore = clamp(accessScore - 7);
    }
  }
  const accessDetailEl = travel
    ? `~${travel.minutes}′ · ${travel.km.toFixed(1)} km`
    : level === 'light'
      ? 'Ελεύθεροι δρόμοι'
      : level === 'moderate'
        ? 'Μέτρια κίνηση'
        : 'Ώρα αιχμής';
  const accessDetailEn = travel
    ? `~${travel.minutes} min · ${travel.km.toFixed(1)} km`
    : level === 'light'
      ? 'Clear roads'
      : level === 'moderate'
        ? 'Moderate traffic'
        : 'Rush hour';

  // 3. Attendance momentum score
  let attendanceScore = 55;
  if (attendance.going >= 6) attendanceScore = 95;
  else if (attendance.going >= 3) attendanceScore = 84;
  else if (attendance.going >= 1) attendanceScore = 68;
  const attendanceDetailEl =
    attendance.going > 0
      ? `${attendance.going} άτομα · ${attendance.groups} ${attendance.groups === 1 ? 'παρέα' : 'παρέες'}`
      : 'Ανοιχτή παρέα';
  const attendanceDetailEn =
    attendance.going > 0
      ? `${attendance.going} going · ${attendance.groups} ${attendance.groups === 1 ? 'group' : 'groups'}`
      : 'Open for group';

  const wWeight = setting === 'outdoor' ? 0.5 : setting === 'unknown' ? 0.4 : 0.25;
  const aWeight = 0.25;
  const pWeight = 1 - wWeight - aWeight;
  const overall = clamp(weatherScore * wWeight + accessScore * aWeight + attendanceScore * pWeight);
  const band: EventReadiness['band'] = overall >= 75 ? 'high' : overall >= 50 ? 'moderate' : 'low';

  const summaryEl =
    band === 'high'
      ? 'Πολύ καλές συνθήκες πραγματοποίησης και συμμετοχής.'
      : band === 'moderate'
        ? 'Καλές πιθανότητες — αξίζει λίγος προγραμματισμός σε ώρα αναχώρησης ή εξοπλισμό.'
        : 'Αυξημένος κίνδυνος ακύρωσης ή χαμηλής προσέλευσης — δες τις προτεινόμενες εναλλακτικές.';
  const summaryEn =
    band === 'high'
      ? 'Strong conditions for the event to go ahead smoothly.'
      : band === 'moderate'
        ? 'Good outlook — a bit of timing or weather prep will help.'
        : 'Higher risk of disruption or drop-off — check the suggested alternatives.';

  return {
    overall,
    band,
    summaryEl,
    summaryEn,
    factors: [
      {
        id: 'weather',
        score: weatherScore,
        labelEl: 'Καιρός',
        labelEn: 'Weather',
        detailEl: weatherDetailEl,
        detailEn: weatherDetailEn,
      },
      {
        id: 'access',
        score: accessScore,
        labelEl: 'Πρόσβαση & Κίνηση',
        labelEn: 'Access & Traffic',
        detailEl: accessDetailEl,
        detailEn: accessDetailEn,
      },
      {
        id: 'attendance',
        score: attendanceScore,
        labelEl: 'Δυναμική Παρέας',
        labelEn: 'Group Momentum',
        detailEl: attendanceDetailEl,
        detailEn: attendanceDetailEn,
      },
    ],
  };
}

/**
 * Returns the hourly forecast slice spanning 1 hour before event start
 * through 1 hour after event end (capped to 7 points for clean readability).
 */
export function eventWindowHours(forecast: Forecast | null, start: Date, end: Date): WeatherHour[] {
  if (!forecast || forecast.hours.length === 0) return [];
  const from = hourKey(new Date(start.getTime() - 3_600_000));
  const to = hourKey(new Date(end.getTime() + 3_600_000));
  return forecast.hours.filter((h) => h.time >= from && h.time <= to).slice(0, 7);
}

export interface TrafficWindowPoint {
  id: 'before' | 'depart' | 'start';
  time: Date;
  factor: number;
  level: TrafficLevel;
  labelEl: string;
  labelEn: string;
}

/** Three-point traffic curve around departure and event start. */
export function trafficWindowPoints(start: Date, leaveAt: Date | null): TrafficWindowPoint[] {
  const before = new Date(start.getTime() - 60 * 60_000);
  const depart = leaveAt ?? new Date(start.getTime() - 30 * 60_000);
  const items: Array<{ id: TrafficWindowPoint['id']; time: Date; labelEl: string; labelEn: string }> = [
    { id: 'before', time: before, labelEl: '1 ώρα πριν', labelEn: '1h before' },
    { id: 'depart', time: depart, labelEl: leaveAt ? 'Αναχώρηση' : '30′ πριν', labelEn: leaveAt ? 'Departure' : '30m before' },
    { id: 'start', time: start, labelEl: 'Έναρξη', labelEn: 'Start' },
  ];
  return items.map((item) => {
    const factor = typicalTrafficFactor(item.time);
    return { ...item, factor, level: trafficLevel(factor) };
  });
}

/** Adds practical context-aware prep tips on top of base advice tips without duplicates. */
export function buildExtendedTips(opts: {
  baseTips: Advice['tips'];
  setting: EventSetting;
  hour: WeatherHour | null;
  originHour: WeatherHour | null;
  day: WeatherDay | null;
  travel: TravelEstimate | null;
  start: Date;
  end: Date | null;
}): ExtendedTip[] {
  const tips: ExtendedTip[] = [...opts.baseTips];
  const has = (id: string) => tips.some((x) => x.id === id);

  if (opts.hour && opts.hour.feelsC <= 12 && opts.setting !== 'indoor' && !has('cold') && !has('warm_layer')) {
    tips.push({
      id: 'warm_layer',
      el: `Αίσθηση ${opts.hour.feelsC}°C — πάρε ζεστό πανωφόρι`,
      en: `Feels like ${opts.hour.feelsC}°C — bring a warm layer`,
    });
  }
  if (opts.hour && opts.hour.tempC >= 29 && opts.setting === 'outdoor' && opts.hour.isDay && !has('heat') && !has('hydrate')) {
    tips.push({
      id: 'hydrate',
      el: 'Ζέστη στον ήλιο — νερό και γυαλιά ηλίου',
      en: 'Warm sunshine — bring water and sunglasses',
    });
  }
  if (opts.travel && opts.travel.mode === 'drive' && opts.travel.km >= 8 && !has('carpool')) {
    tips.push({
      id: 'carpool',
      el: `Απόσταση ${opts.travel.km.toFixed(1)} km — συνεννοηθείτε για κοινή διαδρομή στο chat`,
      en: `${opts.travel.km.toFixed(1)} km trip — coordinate a carpool in group chat`,
    });
  }
  if (opts.day?.sunset && opts.setting === 'outdoor' && opts.end) {
    const sunsetDate = new Date(opts.day.sunset);
    if (!Number.isNaN(sunsetDate.getTime()) && sunsetDate > opts.start && sunsetDate < opts.end && !has('sunset')) {
      const hhmm = `${String(sunsetDate.getHours()).padStart(2, '0')}:${String(sunsetDate.getMinutes()).padStart(2, '0')}`;
      tips.push({
        id: 'sunset',
        el: `Δύση ηλίου στις ${hhmm} — η θερμοκρασία θα πέσει μετά`,
        en: `Sunset at ${hhmm} — temperatures will drop afterwards`,
      });
    }
  }
  if (
    opts.setting === 'indoor' &&
    opts.originHour &&
    isWet(opts.originHour) &&
    !has('rain_start') &&
    !has('umbrella') &&
    !has('rain_origin')
  ) {
    tips.push({
      id: 'rain_origin',
      el: 'Εσωτερικός χώρος, αλλά βρέχει στην αφετηρία σου — πάρε ομπρέλα για τη διαδρομή',
      en: 'Indoor venue, but raining at your start — bring an umbrella for the trip',
    });
  }

  return tips;
}
