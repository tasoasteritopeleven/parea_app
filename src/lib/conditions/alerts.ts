import type { Event } from '../../types';
import { buildAdvice } from './advice';
import { eventSetting } from './setting';
import type { Forecast } from './weather';
import { worstHourBetween } from './weather';

export interface ConditionsAlert {
  /** Once per event and date: a moved event gets a fresh alert. */
  key: string;
  eventId: string;
  el: string;
  en: string;
}

const WEATHER_TIPS = new Set(['rain_off', 'storm', 'wind', 'umbrella', 'heat', 'cold']);
const DAY_EL = ['Κυριακή', 'Δευτέρα', 'Τρίτη', 'Τετάρτη', 'Πέμπτη', 'Παρασκευή', 'Σάββατο'];
const DAY_EN = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];

function when(start: Date, now: Date): { el: string; en: string } {
  const day = (d: Date) => new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime();
  const diff = Math.round((day(start) - day(now)) / 86_400_000);
  const hm = `${String(start.getHours()).padStart(2, '0')}:${String(start.getMinutes()).padStart(2, '0')}`;
  if (diff === 0) return { el: `Σήμερα ${hm}`, en: `Today ${hm}` };
  if (diff === 1) return { el: `Αύριο ${hm}`, en: `Tomorrow ${hm}` };
  return { el: `${DAY_EL[start.getDay()]} ${hm}`, en: `${DAY_EN[start.getDay()]} ${hm}` };
}

/**
 * Heads-up for the person's own plans in the next 48 hours when the weather
 * matters: rain that may spoil an outdoor event, or rain, wind, heat or cold on
 * the way. Nothing is sent for calm weather, so an alert always means something.
 */
export function plannedAlerts(
  plans: { event: Event; range: { start: Date; end: Date } }[],
  forecastFor: (event: Event) => Forecast | null,
  alreadySent: ReadonlySet<string>,
  now = new Date(),
): ConditionsAlert[] {
  const out: ConditionsAlert[] = [];
  for (const { event, range } of plans) {
    const ms = range.start.getTime() - now.getTime();
    if (ms <= 0 || ms > 48 * 3_600_000) continue;
    const setting = eventSetting(event);
    if (setting === 'online') continue;
    const key = `${event.id}@${event.date}T${event.time}`;
    if (alreadySent.has(key)) continue;
    const hour = worstHourBetween(forecastFor(event), range.start, range.end);
    if (!hour) continue;
    const advice = buildAdvice({ setting, hour, start: range.start, end: range.end });
    const tip = advice.tips.find((t) => WEATHER_TIPS.has(t.id));
    if (!tip) continue;
    const w = when(range.start, now);
    out.push({
      key,
      eventId: event.id,
      el: `${w.el} · ${event.title}: ${tip.el}. Δες «Πριν πας».`,
      en: `${w.en} · ${event.title}: ${tip.en}. See “Before you go”.`,
    });
  }
  return out;
}
