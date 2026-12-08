import { haversineKm } from '../haversine';

/** Where the travel time came from; the UI names it so nobody mistakes an estimate for a live reading. */
export type TravelSource = 'live_traffic' | 'typical_traffic' | 'estimate';
export type TravelMode = 'walk' | 'drive';

export interface TravelEstimate {
  minutes: number;
  km: number;
  mode: TravelMode;
  source: TravelSource;
  /** Typical-traffic multiplier used, 1 = free-flowing roads. */
  trafficFactor: number;
}

/**
 * Usual traffic in a Greek city by weekday and hour, as a multiplier on
 * free-flow driving time. Weekday rush hours are the heaviest; Friday evening
 * and Saturday afternoon are busy; nights and Sunday mornings are clear.
 */
export function typicalTrafficFactor(when: Date): number {
  const day = when.getDay(); // 0 Sunday
  const h = when.getHours() + when.getMinutes() / 60;
  const weekday = day >= 1 && day <= 5;
  if (weekday) {
    if (h >= 7 && h < 10) return 1.6;
    if (h >= 14 && h < 18.5) return day === 5 ? 1.7 : 1.6;
    if (h >= 18.5 && h < 21) return day === 5 ? 1.5 : 1.35;
    if (h >= 10 && h < 14) return 1.25;
    if (h >= 21 && h < 23) return 1.1;
    return 1;
  }
  if (day === 6) {
    if (h >= 11 && h < 15) return 1.25;
    if (h >= 18 && h < 23) return 1.25;
    if (h >= 9 && h < 11) return 1.1;
    return 1;
  }
  if (h >= 18 && h < 22) return 1.15;
  if (h >= 11 && h < 18) return 1.1;
  return 1;
}

export type TrafficLevel = 'light' | 'moderate' | 'heavy';

export function trafficLevel(factor: number): TrafficLevel {
  if (factor >= 1.5) return 'heavy';
  if (factor >= 1.2) return 'moderate';
  return 'light';
}

export const TRAFFIC_LABEL: Record<TrafficLevel, { el: string; en: string }> = {
  light: { el: 'Ελεύθεροι δρόμοι', en: 'Clear roads' },
  moderate: { el: 'Μέτρια κίνηση', en: 'Moderate traffic' },
  heavy: { el: 'Ώρα αιχμής', en: 'Rush hour' },
};

const ROAD_FACTOR = 1.35; // roads are longer than the straight line
const WALK_KMH = 4.8;
const CITY_KMH = 28; // free-flowing urban driving, stops included
const OPEN_ROAD_KMH = 60;
const WALK_MAX_KM = 1.5;

/**
 * Offline estimate from the straight-line distance: walk when it is close,
 * otherwise drive at city speeds slowed by the usual traffic at that hour.
 */
export function estimateTravel(from: { lat: number; lng: number }, to: { lat: number; lng: number }, arriveBy: Date): TravelEstimate {
  const km = haversineKm(from.lat, from.lng, to.lat, to.lng) * ROAD_FACTOR;
  if (km <= WALK_MAX_KM) {
    return { minutes: Math.max(1, Math.round((km / WALK_KMH) * 60)), km, mode: 'walk', source: 'estimate', trafficFactor: 1 };
  }
  const speed = km > 25 ? (CITY_KMH * 15 + OPEN_ROAD_KMH * (km - 15)) / km : CITY_KMH;
  const factor = typicalTrafficFactor(new Date(arriveBy.getTime() - ((km / speed) * 60 + 5) * 60_000));
  const minutes = Math.round((km / speed) * 60 * factor + 5); // + parking / last steps
  return { minutes, km, mode: 'drive', source: 'estimate', trafficFactor: factor };
}

/** Leave this many minutes before the start, with a small cushion so nobody arrives at the last second. */
export function leaveBy(start: Date, travelMinutes: number, cushionMinutes = 10): Date {
  return new Date(start.getTime() - (travelMinutes + cushionMinutes) * 60_000);
}

/** Origin sent to the route service, rounded to ~100 m so the exact spot never leaves the device. */
export function roundForPrivacy(v: number): number {
  return Math.round(v * 1000) / 1000;
}
