/**
 * Loyalty metrics (Φ29) — what the app may report, shared by the app and the
 * server. Privacy by design: there is no identifier at all. A device reports
 * only «I was active on day D», the week it first opened the app (its
 * cohort), one-time return milestones, and how many times a few key actions
 * happened that day. No account, page, name, event or location is sent.
 */

export const LOYALTY_EVENTS = ['install', 'active', 'returned_d1', 'returned_w1', 'returned_w2_4'] as const;
export type LoyaltyEvent = (typeof LOYALTY_EVENTS)[number];

export const LOYALTY_ACTIONS = [
  'invite_created',
  'invite_answered',
  'see_again_sent',
  'see_again_match',
  'group_joined',
  'feedback_sent',
  'call_joined',
  'venue_hold_requested',
  'checked_in',
] as const;
export type LoyaltyAction = (typeof LOYALTY_ACTIONS)[number];

/** Per action and day, one device reports at most this many. */
export const LOYALTY_ACTION_CAP = 50;
/** Cohorts smaller than this are shown as «few data», never as a percentage. */
export const LOYALTY_PRIVACY_FLOOR = 5;

export const DAY_PATTERN = /^\d{4}-\d{2}-\d{2}$/;
export const COHORT_PATTERN = /^\d{4}-W\d{2}$/;

/** ISO week («2026-W49») of a YYYY-MM-DD day. */
export function isoWeek(day: string): string {
  const [y, m, d] = day.split('-').map(Number);
  const date = new Date(Date.UTC(y, m - 1, d));
  const dow = date.getUTCDay() || 7;
  date.setUTCDate(date.getUTCDate() + 4 - dow);
  const yearStart = new Date(Date.UTC(date.getUTCFullYear(), 0, 1));
  const week = Math.ceil(((date.getTime() - yearStart.getTime()) / 86_400_000 + 1) / 7);
  return `${date.getUTCFullYear()}-W${String(week).padStart(2, '0')}`;
}

/** Whole days from `a` to `b` (YYYY-MM-DD). */
export function daysBetween(a: string, b: string): number {
  const ms = (s: string) => {
    const [y, m, d] = s.split('-').map(Number);
    return Date.UTC(y, m - 1, d);
  };
  return Math.round((ms(b) - ms(a)) / 86_400_000);
}

export interface LoyaltyDayReport {
  day: string;
  events: LoyaltyEvent[];
  actions: Partial<Record<LoyaltyAction, number>>;
}

export interface LoyaltyPing {
  cohort: string;
  days: LoyaltyDayReport[];
}

/** Accept only the allowlisted shape, bounded; anything else is dropped. */
export function sanitizePing(raw: unknown): LoyaltyPing | null {
  if (!raw || typeof raw !== 'object') return null;
  const r = raw as Record<string, unknown>;
  if (typeof r.cohort !== 'string' || !COHORT_PATTERN.test(r.cohort) || !Array.isArray(r.days)) return null;
  const days: LoyaltyDayReport[] = [];
  for (const d of r.days.slice(0, 14)) {
    if (!d || typeof d !== 'object') return null;
    const day = (d as Record<string, unknown>).day;
    if (typeof day !== 'string' || !DAY_PATTERN.test(day)) return null;
    const evIn = (d as Record<string, unknown>).events;
    const events = Array.isArray(evIn) ? [...new Set(evIn.filter((e): e is LoyaltyEvent => (LOYALTY_EVENTS as readonly string[]).includes(e as string)))] : [];
    const actIn = ((d as Record<string, unknown>).actions ?? {}) as Record<string, unknown>;
    const actions: Partial<Record<LoyaltyAction, number>> = {};
    for (const a of LOYALTY_ACTIONS) {
      const n = Number(actIn[a]);
      if (Number.isInteger(n) && n > 0) actions[a] = Math.min(n, LOYALTY_ACTION_CAP);
    }
    days.push({ day, events, actions });
  }
  return { cohort: r.cohort, days };
}
