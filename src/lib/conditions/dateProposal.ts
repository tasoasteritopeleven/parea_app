/** Success toast after sending cancelled-plan dates to group chat (e2e/event-conditions). */
export const DATE_PROPOSAL_CHAT_TOAST = {
  el: 'Η πρόταση μπήκε στη συνομιλία της παρέας',
  en: 'The proposal is in your group chat',
} as const;

/** Body + poll options so group members see the dates, not only the question. */
export function dateProposalMessage(question: string, dateLabels: readonly string[]): {
  body: string;
  options: { id: string; label: string; voterIds: string[] }[];
} {
  const options = dateLabels.map((label, i) => ({
    id: `opt_${i}`,
    label,
    voterIds: [] as string[],
  }));
  const body = `${question}\n${dateLabels.map((label, i) => `${i + 1}. ${label}`).join('\n')}`;
  return { body, options };
}
