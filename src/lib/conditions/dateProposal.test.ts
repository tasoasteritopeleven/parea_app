import { describe, expect, it } from 'vitest';
import { dateProposalMessage } from './dateProposal';

describe('dateProposalMessage', () => {
  it('puts numbered dates in the body and as poll option labels', () => {
    const question = 'Νέα ημερομηνία για «Βόλτα»;';
    const { body, options } = dateProposalMessage(question, ['Κυρ 7 Δεκ · 19:00', 'Δευ 8 Δεκ · 18:00']);
    expect(body).toBe(`${question}\n1. Κυρ 7 Δεκ · 19:00\n2. Δευ 8 Δεκ · 18:00`);
    expect(options).toEqual([
      { id: 'opt_0', label: 'Κυρ 7 Δεκ · 19:00', voterIds: [] },
      { id: 'opt_1', label: 'Δευ 8 Δεκ · 18:00', voterIds: [] },
    ]);
  });
});
