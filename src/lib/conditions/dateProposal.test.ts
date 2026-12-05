import { describe, expect, it } from 'vitest';
import { DATE_PROPOSAL_CHAT_TOAST, dateProposalMessage } from './dateProposal';

describe('dateProposalMessage', () => {
  it('keeps the cancelled-plan toast copy the e2e spec looks for', () => {
    expect(DATE_PROPOSAL_CHAT_TOAST.el).toBe('Η πρόταση μπήκε στη συνομιλία της παρέας');
    expect(DATE_PROPOSAL_CHAT_TOAST.en).toBe('The proposal is in your group chat');
  });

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
