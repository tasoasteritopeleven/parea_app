import { useSyncExternalStore } from 'react';
import { getCallPresence, subscribeCallPresence, type CallPresence } from '../lib/realtime/socket';

/** Φ29 — a call going on in this chat right now (null when none, or no call server). */
export function useCallPresence(conversationId: string | undefined): CallPresence | null {
  return useSyncExternalStore(
    subscribeCallPresence,
    () => (conversationId ? getCallPresence(conversationId) : null),
    () => null,
  );
}
