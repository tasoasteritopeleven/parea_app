/**
 * Real forecasts from Open-Meteo (no key, already allowed by the CSP). One
 * request covers 16 days for a ~1 km grid cell, so every event card in the
 * same area shares it. Nothing here invents a reading: when the service cannot
 * be reached the caller gets `null` and says so.
 */

export type WeatherKind = 'clear' | 'partly' | 'cloudy' | 'fog' | 'drizzle' | 'rain' | 'snow' | 'storm';

export interface WeatherHour {
  /** Local time at the place, `YYYY-MM-DDTHH:00`. */
  time: string;
  tempC: number;
  feelsC: number;
  /** 0–100. */
  rainChance: number;
  rainMm: number;
  code: number;
  windKmh: number;
  isDay: boolean;
}

export interface WeatherDay {
  date: string;
  code: number;
  maxC: number;
  minC: number;
  rainChance: number;
  sunrise?: string;
  sunset?: string;
}

export interface Forecast {
  lat: number;
  lng: number;
  fetchedAt: number;
  current: WeatherHour | null;
  hours: WeatherHour[];
  days: WeatherDay[];
}

/** How far ahead Open-Meteo forecasts. */
export const FORECAST_HORIZON_DAYS = 16;
const TTL_MS = 30 * 60 * 1000;
const CACHE_PREFIX = 'nakamas.forecast.v2:';
const memory = new Map<string, Forecast>();
const inflight = new Map<string, Promise<Forecast | null>>();

export function weatherKind(code: number): WeatherKind {
  if (code === 0) return 'clear';
  if (code <= 3) return 'partly';
  if (code === 45 || code === 48) return 'fog';
  if (code <= 48) return 'cloudy';
  if (code <= 57) return 'drizzle';
  if (code <= 67 || (code >= 80 && code <= 82)) return 'rain';
  if (code <= 77 || code === 85 || code === 86) return 'snow';
  if (code >= 95) return 'storm';
  return 'cloudy';
}

export const WEATHER_LABEL: Record<WeatherKind, { el: string; en: string }> = {
  clear: { el: 'Αίθριος', en: 'Clear' },
  partly: { el: 'Αραιή συννεφιά', en: 'Partly cloudy' },
  cloudy: { el: 'Συννεφιά', en: 'Cloudy' },
  fog: { el: 'Ομίχλη', en: 'Fog' },
  drizzle: { el: 'Ψιλόβροχο', en: 'Drizzle' },
  rain: { el: 'Βροχή', en: 'Rain' },
  snow: { el: 'Χιόνι', en: 'Snow' },
  storm: { el: 'Καταιγίδα', en: 'Thunderstorm' },
};

export function gridKey(lat: number, lng: number): string {
  return `${lat.toFixed(2)},${lng.toFixed(2)}`;
}

/** Drop a cached/stale reading that is not for this place (or when the place is missing). */
export function forecastMatchingRequest(
  forecast: Forecast | null | undefined,
  lat: number | undefined,
  lng: number | undefined,
): Forecast | null {
  if (typeof lat !== 'number' || typeof lng !== 'number' || !forecast) return null;
  return gridKey(forecast.lat, forecast.lng) === gridKey(lat, lng) ? forecast : null;
}

/** The query both the browser and the server proxy send to Open-Meteo. */
export function forecastQuery(lat: number, lng: number): string {
  const hourly = 'temperature_2m,apparent_temperature,precipitation_probability,precipitation,weather_code,wind_speed_10m,is_day';
  const daily = 'weather_code,temperature_2m_max,temperature_2m_min,precipitation_probability_max,sunrise,sunset';
  return (
    `latitude=${lat.toFixed(2)}&longitude=${lng.toFixed(2)}` +
    `&current=${hourly}&hourly=${hourly}&daily=${daily}&timezone=auto&forecast_days=${FORECAST_HORIZON_DAYS}`
  );
}

export function forecastUrl(lat: number, lng: number): string {
  return `https://api.open-meteo.com/v1/forecast?${forecastQuery(lat, lng)}`;
}

/**
 * Our own server first: one shared cache for everyone and the commercial key
 * when it is set. Static hosting has no /api, so the browser then asks
 * Open-Meteo directly for the rest of the session.
 */
let proxyDown = false;
async function fetchForecastJson(lat: number, lng: number): Promise<OpenMeteoResponse | null> {
  if (!proxyDown) {
    try {
      const r = await fetch(`/api/forecast?lat=${lat.toFixed(2)}&lng=${lng.toFixed(2)}`);
      if (r.ok && (r.headers.get('content-type') ?? '').includes('json')) return (await r.json()) as OpenMeteoResponse;
      proxyDown = true;
    } catch {
      proxyDown = true;
    }
  }
  const r = await fetch(forecastUrl(lat, lng));
  return r.ok ? ((await r.json()) as OpenMeteoResponse) : null;
}

type Num = number | null | undefined;
interface OpenMeteoBlock {
  time?: string[] | string;
  temperature_2m?: Num[] | Num;
  apparent_temperature?: Num[] | Num;
  precipitation_probability?: Num[] | Num;
  precipitation?: Num[] | Num;
  weather_code?: Num[] | Num;
  wind_speed_10m?: Num[] | Num;
  is_day?: Num[] | Num;
}
interface OpenMeteoDaily {
  time?: string[];
  weather_code?: Num[];
  temperature_2m_max?: Num[];
  temperature_2m_min?: Num[];
  precipitation_probability_max?: Num[];
  sunrise?: string[];
  sunset?: string[];
}
export interface OpenMeteoResponse {
  current?: OpenMeteoBlock;
  hourly?: OpenMeteoBlock;
  daily?: OpenMeteoDaily;
}

const num = (v: Num, fallback = 0) => (typeof v === 'number' && Number.isFinite(v) ? v : fallback);
const at = <T,>(v: T[] | T | undefined, i: number): T | undefined => (Array.isArray(v) ? v[i] : v);

function toHour(block: OpenMeteoBlock, i: number, time: string): WeatherHour {
  return {
    time: time.slice(0, 13) + ':00',
    tempC: Math.round(num(at(block.temperature_2m, i))),
    feelsC: Math.round(num(at(block.apparent_temperature, i), num(at(block.temperature_2m, i)))),
    rainChance: Math.round(num(at(block.precipitation_probability, i))),
    rainMm: num(at(block.precipitation, i)),
    code: num(at(block.weather_code, i)),
    windKmh: Math.round(num(at(block.wind_speed_10m, i))),
    isDay: num(at(block.is_day, i), 1) !== 0,
  };
}

/** Turns the Open-Meteo JSON into our shape; drops rows without a temperature. */
export function parseForecast(data: OpenMeteoResponse, lat: number, lng: number, now = Date.now()): Forecast | null {
  const hourly = data.hourly;
  const times = Array.isArray(hourly?.time) ? hourly.time : [];
  const hours: WeatherHour[] = [];
  if (hourly) {
    times.forEach((time, i) => {
      if (typeof at(hourly.temperature_2m, i) === 'number') hours.push(toHour(hourly, i, time));
    });
  }
  const c = data.current;
  const current =
    c && typeof c.temperature_2m === 'number' && typeof c.time === 'string' ? toHour(c, 0, c.time) : null;
  const d = data.daily;
  const days: WeatherDay[] = (d?.time ?? []).map((date, i) => ({
    date,
    code: num(d?.weather_code?.[i]),
    maxC: Math.round(num(d?.temperature_2m_max?.[i])),
    minC: Math.round(num(d?.temperature_2m_min?.[i])),
    rainChance: Math.round(num(d?.precipitation_probability_max?.[i])),
    sunrise: d?.sunrise?.[i],
    sunset: d?.sunset?.[i],
  }));
  if (!current && hours.length === 0) return null;
  return { lat, lng, fetchedAt: now, current, hours, days };
}

function readSession(key: string): Forecast | null {
  try {
    const raw = sessionStorage.getItem(CACHE_PREFIX + key);
    if (!raw) return null;
    const f = JSON.parse(raw) as Forecast;
    return Date.now() - f.fetchedAt < TTL_MS ? f : null;
  } catch {
    return null;
  }
}

function writeSession(key: string, f: Forecast) {
  try {
    sessionStorage.setItem(CACHE_PREFIX + key, JSON.stringify(f));
  } catch {
    /* storage full or blocked: memory cache still works */
  }
}

/** Cached for 30 minutes per ~1 km cell. Resolves to `null` when the service cannot be reached. */
export function loadForecast(lat: number, lng: number): Promise<Forecast | null> {
  const key = gridKey(lat, lng);
  const hit = memory.get(key);
  if (hit && Date.now() - hit.fetchedAt < TTL_MS) return Promise.resolve(hit);
  const stored = readSession(key);
  if (stored) {
    memory.set(key, stored);
    return Promise.resolve(stored);
  }
  const pending = inflight.get(key);
  if (pending) return pending;
  const p = fetchForecastJson(lat, lng)
    .then((data) => {
      const f = data ? parseForecast(data, lat, lng) : null;
      if (f) {
        memory.set(key, f);
        writeSession(key, f);
      }
      return f;
    })
    .catch(() => null)
    .finally(() => inflight.delete(key));
  inflight.set(key, p);
  return p;
}

/** Peek without fetching (cards render instantly when the area is already known). */
export function cachedForecast(lat: number, lng: number): Forecast | null {
  const key = gridKey(lat, lng);
  const hit = memory.get(key);
  if (hit && Date.now() - hit.fetchedAt < TTL_MS) return hit;
  return readSession(key);
}

/** Local `YYYY-MM-DDTHH:00` for a Date, in the device's time zone (events are local to Greece). */
export function hourKey(d: Date): string {
  const p = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}T${p(d.getHours())}:00`;
}

/** The forecast hour for a moment, or null when it is outside the forecast. */
export function forecastAt(f: Forecast | null, when: Date): WeatherHour | null {
  if (!f) return null;
  const key = hourKey(when);
  return f.hours.find((h) => h.time === key) ?? null;
}

/** Worst hour across an event's span (rain chance first, then wind). */
export function worstHourBetween(f: Forecast | null, start: Date, end: Date): WeatherHour | null {
  if (!f) return null;
  const from = hourKey(start);
  const to = hourKey(end);
  const span = f.hours.filter((h) => h.time >= from && h.time <= to);
  if (span.length === 0) return forecastAt(f, start);
  return span.reduce((worst, h) =>
    h.rainChance > worst.rainChance || (h.rainChance === worst.rainChance && h.windKmh > worst.windKmh) ? h : worst,
  );
}

export function dayOf(f: Forecast | null, when: Date): WeatherDay | null {
  if (!f) return null;
  const key = hourKey(when).slice(0, 10);
  return f.days.find((d) => d.date === key) ?? null;
}

/** Whole days until the forecast reaches a date (0 when it already covers it). */
export function daysUntilForecast(when: Date, now = new Date()): number {
  const ms = when.getTime() - now.getTime();
  const days = Math.ceil(ms / 86_400_000);
  return Math.max(0, days - (FORECAST_HORIZON_DAYS - 1));
}
