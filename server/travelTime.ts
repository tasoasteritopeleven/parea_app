import { typicalTrafficFactor, type TravelSource } from '../src/lib/conditions/traffic';

/**
 * Driving time to an event, for the «Πριν πας» panel.
 * - TOMTOM_API_KEY: TomTom Routing with traffic (live near the start, its
 *   historical speeds further ahead).
 * - ROUTING_OSRM_URL (e.g. your own OSRM, or https://router.project-osrm.org
 *   for light use): free-flow route time times the usual traffic at that hour.
 * - Neither: 503, and the app estimates from the distance and says so.
 * Coordinates arrive rounded to ~100 m and are never logged or stored.
 */

export interface TravelQuery {
  from: { lat: number; lng: number };
  to: { lat: number; lng: number };
  arriveAt: Date;
}

export interface TravelAnswer {
  minutes: number;
  km: number;
  source: TravelSource;
  trafficFactor: number;
}

const LIVE_WINDOW_MS = 3 * 3_600_000;
const TTL_MS = 10 * 60_000;
const MAX_CACHE = 500;
const cache = new Map<string, { at: number; answer: TravelAnswer }>();

function validCoord(lat: number, lng: number): boolean {
  return Number.isFinite(lat) && Number.isFinite(lng) && Math.abs(lat) <= 90 && Math.abs(lng) <= 180;
}

/** Parses `?from=lat,lng&to=lat,lng&at=ISO`; null when anything is off. */
export function parseTravelQuery(q: Record<string, unknown>, now = Date.now()): TravelQuery | null {
  const pair = (v: unknown) => {
    if (typeof v !== 'string' || v.length > 40) return null;
    const [a, b] = v.split(',').map(Number);
    return validCoord(a, b) ? { lat: Math.round(a * 1000) / 1000, lng: Math.round(b * 1000) / 1000 } : null;
  };
  const from = pair(q.from);
  const to = pair(q.to);
  const at = typeof q.at === 'string' && q.at.length <= 40 ? new Date(q.at) : null;
  if (!from || !to || !at || Number.isNaN(at.getTime())) return null;
  if (Math.abs(at.getTime() - now) > 40 * 86_400_000) return null;
  return { from, to, arriveAt: at };
}

export function routingConfigured(env: NodeJS.ProcessEnv = process.env): boolean {
  return Boolean(env.TOMTOM_API_KEY || env.ROUTING_OSRM_URL);
}

async function tomtom(q: TravelQuery, key: string, now: number): Promise<TravelAnswer | null> {
  const live = q.arriveAt.getTime() - now < LIVE_WINDOW_MS;
  const when = live ? `departAt=now` : `arriveAt=${encodeURIComponent(q.arriveAt.toISOString())}`;
  const url =
    `https://api.tomtom.com/routing/1/calculateRoute/${q.from.lat},${q.from.lng}:${q.to.lat},${q.to.lng}/json` +
    `?traffic=true&travelMode=car&${when}&key=${encodeURIComponent(key)}`;
  const r = await fetch(url, { signal: AbortSignal.timeout(6000) });
  if (!r.ok) return null;
  const data = (await r.json()) as { routes?: { summary?: { travelTimeInSeconds?: number; lengthInMeters?: number; trafficDelayInSeconds?: number } }[] };
  const s = data.routes?.[0]?.summary;
  if (!s?.travelTimeInSeconds || !s.lengthInMeters) return null;
  const free = s.travelTimeInSeconds - (s.trafficDelayInSeconds ?? 0);
  return {
    minutes: Math.round(s.travelTimeInSeconds / 60) + 5,
    km: s.lengthInMeters / 1000,
    source: live ? 'live_traffic' : 'typical_traffic',
    trafficFactor: free > 0 ? s.travelTimeInSeconds / free : 1,
  };
}

async function osrm(q: TravelQuery, base: string): Promise<TravelAnswer | null> {
  const url = `${base.replace(/\/$/, '')}/route/v1/driving/${q.from.lng},${q.from.lat};${q.to.lng},${q.to.lat}?overview=false`;
  const r = await fetch(url, { signal: AbortSignal.timeout(6000) });
  if (!r.ok) return null;
  const data = (await r.json()) as { routes?: { duration?: number; distance?: number }[] };
  const route = data.routes?.[0];
  if (!route?.duration || !route.distance) return null;
  const departure = new Date(q.arriveAt.getTime() - route.duration * 1000);
  const factor = typicalTrafficFactor(departure);
  return { minutes: Math.round((route.duration / 60) * factor) + 5, km: route.distance / 1000, source: 'typical_traffic', trafficFactor: factor };
}

export async function travelTime(q: TravelQuery, env: NodeJS.ProcessEnv = process.env, now = Date.now()): Promise<TravelAnswer | null> {
  const key = `${q.from.lat},${q.from.lng}>${q.to.lat},${q.to.lng}@${Math.round(q.arriveAt.getTime() / 900_000)}`;
  const hit = cache.get(key);
  if (hit && now - hit.at < TTL_MS) return hit.answer;
  let answer: TravelAnswer | null = null;
  try {
    if (env.TOMTOM_API_KEY) answer = await tomtom(q, env.TOMTOM_API_KEY, now);
    if (!answer && env.ROUTING_OSRM_URL) answer = await osrm(q, env.ROUTING_OSRM_URL);
  } catch {
    answer = null;
  }
  if (answer) {
    if (cache.size >= MAX_CACHE) cache.delete(cache.keys().next().value as string);
    cache.set(key, { at: now, answer });
  }
  return answer;
}
