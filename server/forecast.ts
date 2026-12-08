import { forecastQuery } from '../src/lib/conditions/weather';

/**
 * /api/forecast: one shared, short-lived cache in front of Open-Meteo, so a
 * busy evening costs a few upstream calls per area instead of one per visitor.
 * OPEN_METEO_API_KEY switches to the commercial endpoint (needed for a
 * commercial launch; the free API is for non-commercial use).
 */
const TTL_MS = 15 * 60_000;
const MAX_CACHE = 400;
const cache = new Map<string, { at: number; body: string }>();

export function parseForecastQuery(q: Record<string, unknown>): { lat: number; lng: number } | null {
  const lat = Number(q.lat);
  const lng = Number(q.lng);
  if (!Number.isFinite(lat) || !Number.isFinite(lng) || Math.abs(lat) > 90 || Math.abs(lng) > 180) return null;
  return { lat: Math.round(lat * 100) / 100, lng: Math.round(lng * 100) / 100 };
}

export function upstreamUrl(lat: number, lng: number, env: NodeJS.ProcessEnv = process.env): string {
  const key = env.OPEN_METEO_API_KEY;
  return key
    ? `https://customer-api.open-meteo.com/v1/forecast?${forecastQuery(lat, lng)}&apikey=${encodeURIComponent(key)}`
    : `https://api.open-meteo.com/v1/forecast?${forecastQuery(lat, lng)}`;
}

export async function cachedForecastBody(lat: number, lng: number, env: NodeJS.ProcessEnv = process.env, now = Date.now()): Promise<string | null> {
  const key = `${lat},${lng}`;
  const hit = cache.get(key);
  if (hit && now - hit.at < TTL_MS) return hit.body;
  try {
    const r = await fetch(upstreamUrl(lat, lng, env), { signal: AbortSignal.timeout(6000) });
    if (!r.ok) return null;
    const body = await r.text();
    if (cache.size >= MAX_CACHE) cache.delete(cache.keys().next().value as string);
    cache.set(key, { at: now, body });
    return body;
  } catch {
    return null;
  }
}
