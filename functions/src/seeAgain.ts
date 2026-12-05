/**
 * «Ξανά μαζί» — Cloud Function contract (pure, no Firebase dependency).
 *
 * Trigger: onWrite(seeAgainPicks/{eventId}_{uid}). The rules already checked
 * that the author marked only people from their own group for that event
 * (firestore.rules). The function reads the marks of the people marked —
 * `seeAgainPicks/{eventId}_{to}`, one get per person, at most 12 — and writes
 * a match for each pair that marked each other:
 *
 *   const after = change.after.data();           // null on delete
 *   const reverse = await getAll(after.to.map((to) => pickRef(eventId, to)));
 *   for (const m of newMatches(after, reverse, existingMatchIds)) {
 *     batch.create(db.doc(`seeAgainMatches/${m.id}`), m.doc);   // members read it
 *   }
 *   // Matches only grow: un-marking later does not hide what both learned.
 *
 * The Express server (server/seeAgainStore.ts) applies the same rule with
 * SQLite, so the app behaves the same with either backend.
 */
import { matchKey, SEE_AGAIN_MAX_PICKS } from '../../src/lib/seeAgainCore';

export interface PickDoc {
  uid: string;
  eventId: string;
  to: string[];
}

export interface MatchWrite {
  id: string;
  doc: { eventId: string; members: [string, string]; at: number };
}

/** Matches to create after `mine` was written, given the marks of the people I marked. */
export function newMatches(
  mine: PickDoc | null,
  theirs: readonly (PickDoc | null | undefined)[],
  existingMatchIds: ReadonlySet<string>,
  now: number = Date.now(),
): MatchWrite[] {
  if (!mine) return [];
  const marked = new Set(mine.to.slice(0, SEE_AGAIN_MAX_PICKS).filter((id) => id !== mine.uid));
  const out: MatchWrite[] = [];
  for (const other of theirs) {
    if (!other || other.eventId !== mine.eventId || other.uid === mine.uid) continue;
    if (!marked.has(other.uid) || !other.to.includes(mine.uid)) continue;
    const id = matchKey(mine.eventId, mine.uid, other.uid);
    if (existingMatchIds.has(id) || out.some((m) => m.id === id)) continue;
    const members = (mine.uid < other.uid ? [mine.uid, other.uid] : [other.uid, mine.uid]) as [string, string];
    out.push({ id, doc: { eventId: mine.eventId, members, at: now } });
  }
  return out;
}
