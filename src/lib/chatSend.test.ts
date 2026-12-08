import { describe, expect, it } from 'vitest';
import {
  acceptChatSend,
  chatSendBlockedReason,
  chatSendError,
  CHAT_SEND_FROZEN_REASON,
  rejectChatSend,
} from './chatSend';

describe('chatSend', () => {
  it('blocks frozen and reported chats with the freeze copy', () => {
    expect(chatSendBlockedReason('frozen')).toEqual(CHAT_SEND_FROZEN_REASON);
    expect(chatSendBlockedReason('reported')).toEqual(CHAT_SEND_FROZEN_REASON);
    expect(chatSendBlockedReason('active')).toBeNull();
  });

  it('returns an explicit rejection object', () => {
    expect(rejectChatSend(CHAT_SEND_FROZEN_REASON)).toEqual({
      ok: false,
      id: '',
      reason: CHAT_SEND_FROZEN_REASON,
    });
    expect(acceptChatSend('m_1')).toEqual({ ok: true, id: 'm_1' });
    expect(chatSendError(acceptChatSend('m_1'))).toBeNull();
    expect(chatSendError(rejectChatSend(CHAT_SEND_FROZEN_REASON))).toEqual(CHAT_SEND_FROZEN_REASON);
  });
});
