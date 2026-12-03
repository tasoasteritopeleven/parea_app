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
