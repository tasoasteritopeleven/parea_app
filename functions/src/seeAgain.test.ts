import { describe, expect, it } from 'vitest';
import { newMatches } from './seeAgain';

describe('«Ξανά μαζί» Cloud Function contract', () => {
  const mine = { uid: 'bob', eventId: 'e1', to: ['carol', 'dan'] };

  it('creates a match only where both marked each other for the same event', () => {
    const out = newMatches(
      mine,
      [
        { uid: 'carol', eventId: 'e1', to: ['bob'] },
        { uid: 'dan', eventId: 'e1', to: ['carol'] }, // did not mark bob
      ],
      new Set(),
      5,
    );
    expect(out).toEqual([{ id: 'e1:bob:carol', doc: { eventId: 'e1', members: ['bob', 'carol'], at: 5 } }]);
  });

  it('ignores other events, people I did not mark, missing docs, existing matches and deletes', () => {
    expect(newMatches(mine, [{ uid: 'carol', eventId: 'e2', to: ['bob'] }], new Set())).toEqual([]);
    expect(newMatches(mine, [{ uid: 'eve', eventId: 'e1', to: ['bob'] }], new Set())).toEqual([]);
    expect(newMatches(mine, [null, undefined], new Set())).toEqual([]);
    expect(newMatches(mine, [{ uid: 'carol', eventId: 'e1', to: ['bob'] }], new Set(['e1:bob:carol']))).toEqual([]);
    expect(newMatches(null, [{ uid: 'carol', eventId: 'e1', to: ['bob'] }], new Set())).toEqual([]);
  });

  it('uses one id per pair, whoever wrote last', () => {
    const fromCarol = newMatches({ uid: 'carol', eventId: 'e1', to: ['bob'] }, [{ uid: 'bob', eventId: 'e1', to: ['carol'] }], new Set());
    expect(fromCarol[0].id).toBe('e1:bob:carol');
    expect(fromCarol[0].doc.members).toEqual(['bob', 'carol']);
  });
});
