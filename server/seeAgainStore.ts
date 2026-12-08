/**
 * «Ξανά μαζί» on the server: picks stay here, only matches leave.
 *
 * - `see_again_picks` is never returned by any endpoint, not even to its author
 *   (the app keeps its own copy of what you picked).
 * - `see_again_matches` holds one row per mutual pair and event, revealed to
 *   the two people concerned. A match is permanent: un-picking later does not
 *   hide what both of you already learned.
 *
 * Probing is bounded: picks are capped per event (SEE_AGAIN_MAX_PICKS) and the
 * endpoints are rate-limited. Picking someone who never picked you reveals
 * nothing, and the app only offers people you were actually out with.
 */
import fs from 'node:fs';
import path from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { runtimeDir } from './runtimeDir.ts';
import { SEE_AGAIN_ID_PATTERN, sanitizePicks, type SeeAgainMatch } from '../src/lib/seeAgainCore.ts';

export { SEE_AGAIN_ID_PATTERN, sanitizePicks };

export function openSeeAgainDb(file = path.join(runtimeDir(), 'see-again.db')): DatabaseSync {
  if (file !== ':memory:') fs.mkdirSync(path.dirname(file), { recursive: true });
  const db = new DatabaseSync(file);
  db.exec(`
    CREATE TABLE IF NOT EXISTS see_again_picks (
      event_id TEXT NOT NULL,
      from_uid TEXT NOT NULL,
      to_uid TEXT NOT NULL,
      at TEXT NOT NULL,
      PRIMARY KEY (event_id, from_uid, to_uid)
    );
    CREATE TABLE IF NOT EXISTS see_again_matches (
      event_id TEXT NOT NULL,
      a_uid TEXT NOT NULL,
      b_uid TEXT NOT NULL,
      at TEXT NOT NULL,
      PRIMARY KEY (event_id, a_uid, b_uid)
    );
    CREATE INDEX IF NOT EXISTS see_again_matches_a ON see_again_matches (a_uid);
    CREATE INDEX IF NOT EXISTS see_again_matches_b ON see_again_matches (b_uid);
  `);
  return db;
}

/**
 * Replace `fromUid`'s picks for one event and record any new mutual pair.
 * Returns everyone among the new picks who also picked `fromUid` for it.
 */
export function submitPicks(
  db: DatabaseSync,
  eventId: string,
  fromUid: string,
  toUids: string[],
  now: Date = new Date(),
): { mutual: string[] } {
  const at = now.toISOString();
  const mutual: string[] = [];
  db.exec('BEGIN');
  try {
    db.prepare('DELETE FROM see_again_picks WHERE event_id = ? AND from_uid = ?').run(eventId, fromUid);
    const insert = db.prepare('INSERT INTO see_again_picks (event_id, from_uid, to_uid, at) VALUES (?, ?, ?, ?)');
    const reverse = db.prepare('SELECT 1 AS hit FROM see_again_picks WHERE event_id = ? AND from_uid = ? AND to_uid = ?');
    const match = db.prepare('INSERT OR IGNORE INTO see_again_matches (event_id, a_uid, b_uid, at) VALUES (?, ?, ?, ?)');
    for (const to of toUids) {
      insert.run(eventId, fromUid, to, at);
      if (reverse.get(eventId, to, fromUid)) {
        mutual.push(to);
        const [a, b] = fromUid < to ? [fromUid, to] : [to, fromUid];
        match.run(eventId, a, b, at);
      }
    }
    db.exec('COMMIT');
  } catch (err) {
    db.exec('ROLLBACK');
    throw err;
  }
  return { mutual };
}

/** Matches involving `uid`, newest first, each naming the other person. */
export function listMatches(db: DatabaseSync, uid: string, limit = 200): SeeAgainMatch[] {
  const rows = db
    .prepare(
      `SELECT event_id, a_uid, b_uid, at FROM see_again_matches
       WHERE a_uid = ? OR b_uid = ? ORDER BY at DESC, rowid DESC LIMIT ?`,
    )
    .all(uid, uid, limit) as { event_id: string; a_uid: string; b_uid: string; at: string }[];
  return rows.map((r) => ({ eventId: r.event_id, userId: r.a_uid === uid ? r.b_uid : r.a_uid, at: r.at }));
}

export function validSeeAgainId(value: unknown): value is string {
  return typeof value === 'string' && SEE_AGAIN_ID_PATTERN.test(value);
}
