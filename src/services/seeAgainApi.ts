/**
 * «Ξανά μαζί» on the server: send my picks, learn only mutual matches.
 * Fails soft (null) when there is no API, and the store then keeps the demo
 * behaviour on this device.
 */
import { sanitizePicks, SEE_AGAIN_ID_PATTERN, type SeeAgainMatch } from '../lib/seeAgainCore';
import { identityHeaders, jsonInit, softCall } from './softApi';

export async function submitSeeAgainPicks(
  eventId: string,
  me: string,
  to: string[],
): Promise<{ mutual: string[] } | null> {
  const picks = sanitizePicks(me, to);
  if (!picks || !SEE_AGAIN_ID_PATTERN.test(eventId)) return null;
  const res = await softCall(`/api/see-again/${encodeURIComponent(eventId)}`, {
    method: 'POST',
    ...jsonInit({ to: picks }, await identityHeaders(me)),
  });
  const mutual = (res?.body as { mutual?: unknown } | null | undefined)?.mutual;
  if (!res || res.status !== 200 || !Array.isArray(mutual)) return null;
  // Only ids I actually picked can come back as matches.
  return { mutual: mutual.filter((id): id is string => typeof id === 'string' && picks.includes(id)) };
}

export async function fetchSeeAgainMatches(me: string): Promise<SeeAgainMatch[] | null> {
  const res = await softCall('/api/see-again/matches', { headers: await identityHeaders(me) });
  const list = (res?.body as { matches?: unknown } | null | undefined)?.matches;
  if (!res || res.status !== 200 || !Array.isArray(list)) return null;
  return list
    .filter(
      (m): m is SeeAgainMatch =>
        Boolean(m) &&
        typeof (m as SeeAgainMatch).eventId === 'string' &&
        typeof (m as SeeAgainMatch).userId === 'string' &&
        SEE_AGAIN_ID_PATTERN.test((m as SeeAgainMatch).userId) &&
        (m as SeeAgainMatch).userId !== me,
    )
    .map((m) => ({ eventId: m.eventId, userId: m.userId, at: String(m.at) }));
}
