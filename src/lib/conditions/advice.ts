import type { EventSetting } from './setting';
import { leaveBy, trafficLevel, type TravelEstimate } from './traffic';
import type { WeatherDay, WeatherHour } from './weather';
import { weatherKind } from './weather';

export type ConditionLevel = 'good' | 'watch' | 'risk';

export type TipId = 'umbrella' | 'rain_off' | 'storm' | 'wind' | 'heat' | 'cold' | 'leave_early' | 'rain_start' | 'rain_slow' | 'sunset' | 'short_group';

export interface Tip {
  id: TipId;
  el: string;
  en: string;
}

export interface Advice {
  level: ConditionLevel;
  tips: Tip[];
  /** Weather alone puts this outdoor event at risk: worth showing other dates. */
  weatherRisk: boolean;
}

const RAIN_LIKELY = 60;
const RAIN_POSSIBLE = 40;

/** Rain the person would actually get wet in, or that slows the roads. */
export function isWet(h: WeatherHour | null | undefined): boolean {
  if (!h) return false;
  const kind = weatherKind(h.code);
  return h.rainChance >= RAIN_LIKELY || h.rainMm >= 1 || kind === 'rain' || kind === 'storm';
}

/** Wet roads are slower: about 15% more driving time, never less than 5 minutes. */
export function rainDelayMinutes(travel: TravelEstimate | null | undefined, wet: boolean): number {
  if (!travel || !wet || travel.mode !== 'drive') return 0;
  return Math.max(5, Math.round((travel.minutes * 0.15) / 5) * 5);
}

/** Same leave-by as «Πριν πας»: travel + cushion + rain delay when the drive is wet. */
export function rainAdjustedLeaveBy(
  start: Date,
  travel: TravelEstimate,
  hour: WeatherHour | null | undefined,
  originHour?: WeatherHour | null,
): Date {
  return leaveBy(start, travel.minutes + rainDelayMinutes(travel, isWet(originHour) || isWet(hour)));
}

function hhmm(iso: string | undefined): string | null {
  return iso && iso.length >= 16 ? iso.slice(11, 16) : null;
}

/**
 * Plain advice from the forecast, the trip and the group. Outdoor events can
 * be rained off; indoor ones only make the trip wetter; a long trip in rain is
 * flagged even for indoor events, because that is when people stay home.
 */
export function buildAdvice(input: {
  setting: EventSetting;
  hour: WeatherHour | null;
  day?: WeatherDay | null;
  start: Date;
  /** When it ends; the sunset note only shows when it gets dark during the event. */
  end?: Date | null;
  travel?: TravelEstimate | null;
  /** Forecast where the person starts from, at the time they should leave (with their permission). */
  originHour?: WeatherHour | null;
  /** When they should leave, for the «raining where you are» line. */
  leaveAt?: Date | null;
  /** The person's own group still needs this many people. */
  groupNeeds?: number;
}): Advice {
  const { setting, hour, day, travel, start } = input;
  const tips: Tip[] = [];
  let level: ConditionLevel = 'good';
  let weatherRisk = false;
  const raise = (to: ConditionLevel) => {
    if (to === 'risk' || (to === 'watch' && level === 'good')) level = to;
  };

  if (hour && setting !== 'online') {
    const kind = weatherKind(hour.code);
    const rainy = hour.rainChance >= RAIN_LIKELY || hour.rainMm >= 1 || kind === 'rain';
    const maybeRain = !rainy && (hour.rainChance >= RAIN_POSSIBLE || kind === 'drizzle');
    if (kind === 'storm') {
      tips.push({ id: 'storm', el: 'Καταιγίδα στην πρόγνωση', en: 'Thunderstorm forecast' });
      raise(setting === 'outdoor' ? 'risk' : 'watch');
      weatherRisk = setting === 'outdoor';
    } else if (rainy && setting === 'outdoor') {
      tips.push({ id: 'rain_off', el: `Βροχή ${hour.rainChance}%: μπορεί να χαλάσει την έξοδο`, en: `Rain ${hour.rainChance}%: it may spoil the outing` });
      raise('risk');
      weatherRisk = true;
    } else if (rainy || maybeRain) {
      tips.push({ id: 'umbrella', el: `Πάρε ομπρέλα · βροχή ${hour.rainChance}%`, en: `Take an umbrella · rain ${hour.rainChance}%` });
      raise('watch');
    }
    if (hour.windKmh >= 50 && setting !== 'indoor') {
      tips.push({ id: 'wind', el: `Δυνατός αέρας ${hour.windKmh} km/h`, en: `Strong wind ${hour.windKmh} km/h` });
      raise(setting === 'outdoor' ? 'risk' : 'watch');
      if (setting === 'outdoor') weatherRisk = true;
    }
    if (hour.feelsC >= 35 && setting !== 'indoor') {
      tips.push({ id: 'heat', el: `Ζέστη ${hour.feelsC}°: νερό και σκιά`, en: `Hot ${hour.feelsC}°: water and shade` });
      raise('watch');
    } else if (hour.feelsC <= 5 && setting !== 'indoor') {
      tips.push({ id: 'cold', el: `Κρύο ${hour.feelsC}°: ντύσου ζεστά`, en: `Cold ${hour.feelsC}°: dress warmly` });
      raise('watch');
    }
  }

  // The trip: rain where the person starts, and slower roads in the wet.
  if (setting !== 'online' && travel) {
    const startWet = isWet(input.originHour);
    if (startWet && input.leaveAt) {
      const at = `${String(input.leaveAt.getHours()).padStart(2, '0')}:${String(input.leaveAt.getMinutes()).padStart(2, '0')}`;
      if (!tips.some((t) => t.id === 'umbrella')) {
        tips.push({ id: 'rain_start', el: `Βρέχει εκεί που ξεκινάς στις ${at}: πάρε ομπρέλα`, en: `Rain where you start at ${at}: take an umbrella` });
      }
      raise('watch');
    }
    const extra = rainDelayMinutes(travel, startWet || isWet(hour));
    if (extra > 0) {
      tips.push({ id: 'rain_slow', el: `Με βροχή η διαδρομή θέλει ~${extra}′ παραπάνω`, en: `Rain adds ~${extra} min to the trip` });
      raise('watch');
    }
  }

  if (travel && travel.mode === 'drive' && trafficLevel(travel.trafficFactor) === 'heavy') {
    const extra = Math.max(5, Math.round((travel.minutes * (travel.trafficFactor - 1)) / travel.trafficFactor / 5) * 5);
    tips.push({ id: 'leave_early', el: `Ώρα αιχμής: φύγε ${extra}' νωρίτερα`, en: `Rush hour: leave ${extra} min earlier` });
    raise('watch');
  }

  if (setting === 'outdoor' && day?.sunset && input.end) {
    const sunset = hhmm(day.sunset);
    const fmt = (d: Date) => `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;
    // Only when it gets dark while the event is on.
    if (sunset && fmt(start) < sunset && fmt(input.end) > sunset) {
      tips.push({ id: 'sunset', el: `Νυχτώνει στις ${sunset}`, en: `Dark from ${sunset}` });
    }
  }

  if (input.groupNeeds && input.groupNeeds > 0) {
    tips.push({
      id: 'short_group',
      el: input.groupNeeds === 1 ? 'Λείπει 1 άτομο για να επιβεβαιωθεί η παρέα σου' : `Λείπουν ${input.groupNeeds} άτομα για να επιβεβαιωθεί η παρέα σου`,
      en: input.groupNeeds === 1 ? 'Your group needs 1 more person to confirm' : `Your group needs ${input.groupNeeds} more people to confirm`,
    });
    raise('watch');
  }

  return { level, tips, weatherRisk };
}
