import type { BrowserContext, Page } from '@playwright/test';

/** Open-Meteo-shaped forecast in the browser's local time, so tests never call the real service. */
export function meteoFixture(now: Date, rainy: Record<string, { from: number; to: number; chance: number; code: number }> = {}) {
  const pad = (n: number) => String(n).padStart(2, '0');
  const key = (d: Date) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:00`;
  const start = new Date(now);
  start.setHours(0, 0, 0, 0);
  const hourly = {
    time: [] as string[],
    temperature_2m: [] as number[],
    apparent_temperature: [] as number[],
    precipitation_probability: [] as number[],
    precipitation: [] as number[],
    weather_code: [] as number[],
    wind_speed_10m: [] as number[],
    is_day: [] as number[],
  };
  for (let i = 0; i < 16 * 24; i++) {
    const d = new Date(start.getTime() + i * 3_600_000);
    const k = key(d);
    const h = d.getHours();
    const wet = rainy[k.slice(0, 10)] && h >= rainy[k.slice(0, 10)].from && h <= rainy[k.slice(0, 10)].to ? rainy[k.slice(0, 10)] : null;
    hourly.time.push(k);
    hourly.temperature_2m.push(14);
    hourly.apparent_temperature.push(13);
    hourly.precipitation_probability.push(wet ? wet.chance : 5);
    hourly.precipitation.push(wet ? 2.4 : 0);
    hourly.weather_code.push(wet ? wet.code : 1);
    hourly.wind_speed_10m.push(10);
    hourly.is_day.push(h >= 7 && h < 17 ? 1 : 0);
  }
  const days = Array.from({ length: 16 }, (_, d) => key(new Date(start.getTime() + d * 86_400_000)).slice(0, 10));
  const i = hourly.time.indexOf(key(now));
  return {
    current: { time: key(now), temperature_2m: 14, apparent_temperature: 13, precipitation_probability: 5, precipitation: 0, weather_code: hourly.weather_code[i] ?? 1, wind_speed_10m: 10, is_day: 1 },
    hourly,
    daily: {
      time: days,
      weather_code: days.map((d) => (rainy[d] ? rainy[d].code : 1)),
      temperature_2m_max: days.map(() => 18),
      temperature_2m_min: days.map(() => 9),
      precipitation_probability_max: days.map((d) => (rainy[d] ? rainy[d].chance : 10)),
      sunrise: days.map((d) => `${d}T07:12`),
      sunset: days.map((d) => `${d}T17:08`),
    },
  };
}

/** Serve the fixture for every Open-Meteo request of this context. `rainy` can change between navigations. */
export async function mockOpenMeteo(ctx: BrowserContext | Page, rainy: () => Record<string, { from: number; to: number; chance: number; code: number }> = () => ({})) {
  const serve = (route: Parameters<Parameters<BrowserContext['route']>[1]>[0]) =>
    route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(meteoFixture(new Date(), rainy())) });
  // The app asks our server first (/api/forecast), then Open-Meteo directly: both get the fixture.
  await ctx.route('**/api/forecast?**', serve);
  await ctx.route('https://api.open-meteo.com/**', serve);
}
