/**
 * Loyalty metrics on the device (Φ29). See src/lib/loyaltyCore.ts for what may
 * be reported. This file keeps, in this browser only, the day it first opened
 * the app, which one-time milestones were already reported, and today's
 * action counts — and sends them, without any identifier, to the app's own
 * server. Off when the person opts out in Settings, or when the browser sends
 * Global Privacy Control / Do Not Track. On static hosting nothing is sent.
 */
import { useUIStore } from '../store/uiStore';
import { softCall, jsonInit } from '../services/softApi';
import { LOYALTY_ACTION_CAP, daysBetween, isoWeek, type LoyaltyAction, type LoyaltyDayReport, type LoyaltyEvent } from './loyaltyCore';

const KEY = 'nakamas-loyalty-v1';
const KEEP_DAYS = 14;

interface LocalState {
  firstDay: string;
  /** One-time milestones already accepted by the server. */
  sent: Partial<Record<LoyaltyEvent, true>>;
  /** Days not yet reported, with that day's action counts. */
  pending: Record<string, Partial<Record<LoyaltyAction, number>>>;
  /** The last day whose «active» was accepted — a day is counted once, however many flushes. */
  activeSent?: string;
}

export function localDay(now = new Date()): string {
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, '0');
  const d = String(now.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

export function metricsAllowed(): boolean {
  if (typeof navigator === 'undefined') return false;
  const nav = navigator as Navigator & { globalPrivacyControl?: boolean };
  if (nav.globalPrivacyControl === true || nav.doNotTrack === '1') return false;
  try {
    return !useUIStore.getState().metricsOptOut;
  } catch {
    return false;
  }
}

function load(today: string): LocalState {
  try {
    const raw = localStorage.getItem(KEY);
    const s = raw ? (JSON.parse(raw) as LocalState) : null;
    if (s && typeof s.firstDay === 'string' && s.pending && typeof s.pending === 'object') {
      return { firstDay: s.firstDay, sent: s.sent ?? {}, pending: s.pending, activeSent: s.activeSent };
    }
  } catch {
    /* start fresh */
  }
  return { firstDay: today, sent: {}, pending: {} };
}

function save(s: LocalState) {
  // Never keep more than two weeks of unsent days (e.g. a static host with no server).
  const days = Object.keys(s.pending).sort();
  for (const d of days.slice(0, Math.max(0, days.length - KEEP_DAYS))) delete s.pending[d];
  try {
    localStorage.setItem(KEY, JSON.stringify(s));
  } catch {
    /* storage full or blocked: metrics are optional */
  }
}

/** Today counts as an active day (call when the app opens). */
export function markActive(now = new Date()): void {
  if (!metricsAllowed()) return;
  const today = localDay(now);
  const s = load(today);
  s.pending[today] ??= {};
  save(s);
}

/** One more of a key action today. Never throws. */
export function countAction(action: LoyaltyAction, now = new Date()): void {
  if (!metricsAllowed()) return;
  const today = localDay(now);
  const s = load(today);
  const day = (s.pending[today] ??= {});
  day[action] = Math.min((day[action] ?? 0) + 1, LOYALTY_ACTION_CAP);
  save(s);
}

/** What the next ping says (pure: no storage, no network). */
export function buildDays(s: LocalState): { days: LoyaltyDayReport[]; milestones: LoyaltyEvent[] } {
  const sent = { ...s.sent };
  const milestones: LoyaltyEvent[] = [];
  const days = Object.keys(s.pending)
    .sort()
    .map((day) => {
      const n = daysBetween(s.firstDay, day);
      const events: LoyaltyEvent[] = day === s.activeSent ? [] : ['active'];
      const once = (e: LoyaltyEvent, when: boolean) => {
        if (when && !sent[e]) {
          sent[e] = true;
          events.push(e);
          milestones.push(e);
        }
      };
      once('install', true);
      once('returned_d1', n === 1);
      once('returned_w1', n >= 1 && n <= 7);
      once('returned_w2_4', n >= 8 && n <= 28);
      return { day, events, actions: s.pending[day] };
    })
    .filter((d) => d.events.length > 0 || Object.keys(d.actions).length > 0);
  return { days, milestones };
}

let flushing = false;

/** Send what is pending. Today stays pending (more may happen); earlier days clear once accepted. */
export async function flushLoyalty(now = new Date()): Promise<boolean> {
  if (flushing || !metricsAllowed()) return false;
  const today = localDay(now);
  const s = load(today);
  const { days, milestones } = buildDays(s);
  if (days.length === 0) return false;
  flushing = true;
  try {
    const res = await softCall('/api/metrics/ping', { method: 'POST', ...jsonInit({ cohort: isoWeek(s.firstDay), days }) });
    if (res?.status !== 200) return false;
    const after = load(today);
    for (const m of milestones) after.sent[m] = true;
    if (days.some((d) => d.day === today)) after.activeSent = today;
    // Earlier days are done; today's counts were added on the server, so today counts on from zero.
    for (const d of Object.keys(after.pending)) {
      if (d < today) delete after.pending[d];
    }
    after.pending[today] = {};
    save(after);
    return true;
  } finally {
    flushing = false;
  }
}

/** Forget everything this browser kept for metrics (used by the Settings opt-out). */
export function clearLoyaltyData(): void {
  try {
    localStorage.removeItem(KEY);
  } catch {
    /* nothing to clear */
  }
}
