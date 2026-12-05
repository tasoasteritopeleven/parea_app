/**
 * «Ξανά μαζί» — the rules every side shares: the app (demo mode), the Express
 * server (server/seeAgainStore.ts) and the Cloud Function contract
 * (functions/src/seeAgain.ts). Pure: no storage, no network.
 *
 * Privacy model: a pick says «I'd like to see X again after event E». Picks
 * are never readable by anyone but their author. A *match* exists when both
 * people picked each other for the same event, and only matches are revealed,
 * to the two people concerned.
 */

/** Same shape as the app's user and event ids (`u4`, `e12`, Firebase uids). */
export const SEE_AGAIN_ID_PATTERN = /^[A-Za-z0-9_-]{1,64}$/;
/** An outing is a small group: nobody needs more marks than this per event. */
export const SEE_AGAIN_MAX_PICKS = 12;

export interface SeeAgainMatch {
  eventId: string;
  /** The other person (never the viewer). */
  userId: string;
  at: string;
}

/** Clean a list of picks: valid ids, no duplicates, never yourself, capped. */
export function sanitizePicks(fromUserId: string, to: unknown): string[] | null {
  if (!Array.isArray(to)) return null;
  const out: string[] = [];
  for (const raw of to) {
    if (typeof raw !== 'string' || !SEE_AGAIN_ID_PATTERN.test(raw)) return null;
    if (raw === fromUserId || out.includes(raw)) continue;
    out.push(raw);
  }
  return out.slice(0, SEE_AGAIN_MAX_PICKS);
}

/** The people among `chosen` who also picked `me` for `eventId`. */
export function mutualAmong(
  picks: readonly { fromUserId: string; toUserId: string; eventId: string }[],
  eventId: string,
  me: string,
  chosen: readonly string[],
): string[] {
  const pickedMe = new Set(picks.filter((p) => p.eventId === eventId && p.toUserId === me).map((p) => p.fromUserId));
  return chosen.filter((id) => pickedMe.has(id));
}

/** One key per pair and event, whatever the order of the two people. */
export function matchKey(eventId: string, a: string, b: string): string {
  return a < b ? `${eventId}:${a}:${b}` : `${eventId}:${b}:${a}`;
}
