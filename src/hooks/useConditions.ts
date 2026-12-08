import { useEffect, useState, useSyncExternalStore } from 'react';
import { cachedForecast, forecastMatchingRequest, loadForecast, type Forecast } from '../lib/conditions/weather';
import { estimateTravel, roundForPrivacy, type TravelEstimate } from '../lib/conditions/traffic';
import { haversineKm } from '../lib/haversine';

export type ForecastStatus = 'loading' | 'ready' | 'unavailable';

/** Forecast for a place, refreshed every 30 minutes while on screen. */
export function useForecast(lat: number | undefined, lng: number | undefined): { forecast: Forecast | null; status: ForecastStatus } {
  const has = typeof lat === 'number' && typeof lng === 'number';
  const [state, setState] = useState<{ forecast: Forecast | null; status: ForecastStatus }>(() => {
    const hit = has ? cachedForecast(lat, lng) : null;
    return { forecast: hit, status: hit ? 'ready' : has ? 'loading' : 'unavailable' };
  });
  useEffect(() => {
    if (!has) {
      setState({ forecast: null, status: 'unavailable' });
      return;
    }
    let alive = true;
    const hit = cachedForecast(lat, lng);
    setState(hit ? { forecast: hit, status: 'ready' } : { forecast: null, status: 'loading' });
    const run = () =>
      loadForecast(lat, lng).then((f) => {
        if (alive) setState({ forecast: f, status: f ? 'ready' : 'unavailable' });
      });
    void run();
    const id = window.setInterval(run, 30 * 60 * 1000);
    return () => {
      alive = false;
      window.clearInterval(id);
    };
  }, [has, lat, lng]);
  if (!has) return { forecast: null, status: 'unavailable' };
  const matched = forecastMatchingRequest(state.forecast, lat, lng);
  if (matched) return { forecast: matched, status: state.status };
  return { forecast: null, status: state.status === 'unavailable' ? 'unavailable' : 'loading' };
}

/* ── The person's own location: asked once, kept on this device, never shared ── */

export type LocationStatus = 'off' | 'asking' | 'on' | 'denied' | 'unsupported';
interface LocationState {
  status: LocationStatus;
  position: { lat: number; lng: number } | null;
}

const CONSENT_KEY = 'nakamas.location-consent.v1';
const POSITION_KEY = 'nakamas.location-session.v1';
let locState: LocationState = { status: 'off', position: null };
const listeners = new Set<() => void>();
const emit = (next: LocationState) => {
  locState = next;
  listeners.forEach((l) => l());
};

function readSessionPosition(): { lat: number; lng: number } | null {
  try {
    const raw = sessionStorage.getItem(POSITION_KEY);
    return raw ? (JSON.parse(raw) as { lat: number; lng: number }) : null;
  } catch {
    return null;
  }
}

function hasConsent(): boolean {
  try {
    return localStorage.getItem(CONSENT_KEY) === '1';
  } catch {
    return false;
  }
}

function locate(silent: boolean) {
  if (typeof navigator === 'undefined' || !navigator.geolocation) {
    emit({ status: 'unsupported', position: null });
    return;
  }
  if (!silent) emit({ ...locState, status: 'asking' });
  navigator.geolocation.getCurrentPosition(
    (pos) => {
      // Rounded to ~100 m before it is kept anywhere.
      const position = { lat: roundForPrivacy(pos.coords.latitude), lng: roundForPrivacy(pos.coords.longitude) };
      try {
        localStorage.setItem(CONSENT_KEY, '1');
        sessionStorage.setItem(POSITION_KEY, JSON.stringify(position));
      } catch {
        /* memory only */
      }
      emit({ status: 'on', position });
    },
    () => {
      try {
        localStorage.removeItem(CONSENT_KEY);
      } catch {
        /* ignore */
      }
      emit({ status: silent ? 'off' : 'denied', position: null });
    },
    { enableHighAccuracy: false, timeout: 10000, maximumAge: 5 * 60 * 1000 },
  );
}

let booted = false;
function boot() {
  if (booted || typeof window === 'undefined') return;
  booted = true;
  const saved = readSessionPosition();
  if (saved && hasConsent()) {
    locState = { status: 'on', position: saved };
    return;
  }
  // Said yes before: refresh quietly, without a new prompt.
  if (hasConsent()) locate(true);
}

/**
 * The person's position for travel times and local weather. Only after they
 * tap to allow it; rounded to ~100 m; kept for this browser session only and
 * never written to their profile, groups or chats.
 */
export function useMyLocation() {
  boot();
  const state = useSyncExternalStore(
    (l) => {
      listeners.add(l);
      return () => listeners.delete(l);
    },
    () => locState,
    () => locState,
  );
  return {
    ...state,
    enable: () => locate(false),
    disable: () => {
      try {
        localStorage.removeItem(CONSENT_KEY);
        sessionStorage.removeItem(POSITION_KEY);
      } catch {
        /* ignore */
      }
      emit({ status: 'off', position: null });
    },
  };
}

/* ── Travel time: the route service when the server has one, an honest estimate otherwise ── */

const travelCache = new Map<string, TravelEstimate>();
let routeServiceDown = false;

export function useTravelTime(
  from: { lat: number; lng: number } | null,
  to: { lat: number; lng: number } | null,
  arriveBy: Date | null,
): TravelEstimate | null {
  const key = from && to && arriveBy ? `${from.lat},${from.lng}>${to.lat},${to.lng}@${Math.round(arriveBy.getTime() / 900_000)}` : null;
  const [result, setResult] = useState<TravelEstimate | null>(() => (key ? travelCache.get(key) ?? null : null));
  useEffect(() => {
    if (!key || !from || !to || !arriveBy) {
      setResult(null);
      return;
    }
    const hit = travelCache.get(key);
    if (hit) {
      setResult(hit);
      return;
    }
    const estimate = estimateTravel(from, to, arriveBy);
    setResult(estimate);
    if (estimate.mode === 'walk' || routeServiceDown) {
      travelCache.set(key, estimate);
      return;
    }
    let alive = true;
    const url = `/api/travel-time?from=${from.lat},${from.lng}&to=${to.lat},${to.lng}&at=${encodeURIComponent(arriveBy.toISOString())}`;
    fetch(url)
      .then((r) => {
        if (r.status === 503 || r.status === 404) routeServiceDown = true;
        return r.ok ? (r.json() as Promise<{ minutes: number; km: number; source: TravelEstimate['source']; trafficFactor: number }>) : null;
      })
      .then((data) => {
        const next: TravelEstimate =
          data && Number.isFinite(data.minutes)
            ? { minutes: data.minutes, km: data.km, mode: 'drive', source: data.source, trafficFactor: data.trafficFactor }
            : estimate;
        travelCache.set(key, next);
        if (alive) setResult(next);
      })
      .catch(() => {
        travelCache.set(key, estimate);
      });
    return () => {
      alive = false;
    };
    // `key` covers from, to and arriveBy.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key]);
  return result;
}

export function distanceKm(a: { lat: number; lng: number } | null, b: { lat: number; lng: number } | null): number | null {
  return a && b ? haversineKm(a.lat, a.lng, b.lat, b.lng) : null;
}
