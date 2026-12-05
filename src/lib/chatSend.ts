/** Result of sendMessage / sendRichMessage so callers never assume success. */
export type ChatSendResult =
  | { ok: true; id: string }
  | { ok: false; id: ''; reason: { el: string; en: string } };

export const CHAT_SEND_FROZEN_REASON = {
  el: 'Παγωμένη από συντονισμό',
  en: 'Frozen by moderation',
} as const;

export function chatSendBlockedReason(status: string | undefined): { el: string; en: string } | null {
  if (status === 'frozen' || status === 'reported') {
    return { el: CHAT_SEND_FROZEN_REASON.el, en: CHAT_SEND_FROZEN_REASON.en };
  }
  return null;
}

export function rejectChatSend(reason: { el: string; en: string }): ChatSendResult {
  return { ok: false, id: '', reason };
}

export function acceptChatSend(id: string): ChatSendResult {
  return { ok: true, id };
}

export function chatSendError(sent: ChatSendResult): { el: string; en: string } | null {
  return 'reason' in sent ? sent.reason : null;
}
