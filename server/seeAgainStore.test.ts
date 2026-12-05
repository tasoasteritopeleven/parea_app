// @vitest-environment node
import { describe, expect, it } from 'vitest';
import { listMatches, openSeeAgainDb, sanitizePicks, submitPicks } from './seeAgainStore';

describe('«Ξανά μαζί» on the server', () => {
  it('cleans picks: valid ids, no self, no duplicates, at most 12', () => {
    expect(sanitizePicks('u1', ['u2', 'u2', 'u1', 'u3'])).toEqual(['u2', 'u3']);
    expect(sanitizePicks('u1', ['bad id'])).toBeNull();
    expect(sanitizePicks('u1', 'u2')).toBeNull();
    expect(sanitizePicks('u1', Array.from({ length: 20 }, (_, i) => `p${i}`))).toHaveLength(12);
  });

  it('reveals only mutual marks, to both people, once per pair and event', () => {
    const db = openSeeAgainDb(':memory:');
    const t = (n: number) => new Date(Date.UTC(2026, 11, 1, 20, n));
    // Alex marks Elena and Nikos; nobody has marked Alex yet.
    expect(submitPicks(db, 'e4', 'u1', ['u4', 'u3'], t(0))).toEqual({ mutual: [] });
    expect(listMatches(db, 'u1')).toEqual([]);
    // Elena marks Alex later, from her own phone: both now see the match.
    expect(submitPicks(db, 'e4', 'u4', ['u1'], t(1))).toEqual({ mutual: ['u1'] });
    expect(listMatches(db, 'u1')).toEqual([{ eventId: 'e4', userId: 'u4', at: t(1).toISOString() }]);
    expect(listMatches(db, 'u4')).toEqual([{ eventId: 'e4', userId: 'u1', at: t(1).toISOString() }]);
    // Nikos never marked Alex: he learns nothing, and neither does Alex.
    expect(listMatches(db, 'u3')).toEqual([]);
    // Saving again keeps a single match.
    submitPicks(db, 'e4', 'u4', ['u1'], t(2));
    expect(listMatches(db, 'u1')).toHaveLength(1);
    // A different event is a different match.
    submitPicks(db, 'e5', 'u1', ['u4'], t(3));
    expect(submitPicks(db, 'e5', 'u4', ['u1'], t(4)).mutual).toEqual(['u1']);
    expect(listMatches(db, 'u1').map((m) => m.eventId)).toEqual(['e5', 'e4']);
  });

  it('replaces my picks: un-marking stops future matches but keeps a revealed one', () => {
    const db = openSeeAgainDb(':memory:');
    submitPicks(db, 'e1', 'a', ['b', 'c']);
    submitPicks(db, 'e1', 'a', ['b']); // un-marked c
    expect(submitPicks(db, 'e1', 'c', ['a']).mutual).toEqual([]);
    expect(submitPicks(db, 'e1', 'b', ['a']).mutual).toEqual(['a']);
    submitPicks(db, 'e1', 'a', []);
    expect(listMatches(db, 'b')).toHaveLength(1);
  });
});
