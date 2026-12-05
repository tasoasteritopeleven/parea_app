export type ChatPollDraft = { q: string; opts: string[] };

const drafts = new Map<string, ChatPollDraft>();

function isEmpty(draft: ChatPollDraft): boolean {
  return !draft.q.trim() && draft.opts.every((o) => !o.trim());
}

export function readPollDraft(id: string): ChatPollDraft | undefined {
  return drafts.get(id);
}

export function writePollDraft(id: string, draft: ChatPollDraft): void {
  if (isEmpty(draft)) drafts.delete(id);
  else drafts.set(id, { q: draft.q, opts: [...draft.opts] });
}

export function clearPollDraft(id: string): void {
  drafts.delete(id);
}
