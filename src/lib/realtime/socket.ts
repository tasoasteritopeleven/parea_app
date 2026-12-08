import { io, Socket } from 'socket.io-client';
import { appEnv } from '../config/env';
import { getAuthToken } from '../authToken';

let socket: Socket | null = null;

/** Φ29 — calls going on in my chats, as the server last said (conversationId → state). */
export interface CallPresence {
  conversationId: string;
  count: number;
  mode: 'video' | 'audio' | null;
  startedBy: string | null;
  userIds: string[];
}
const callPresence = new Map<string, CallPresence>();
const presenceListeners = new Set<() => void>();

export function getCallPresence(conversationId: string): CallPresence | null {
  return callPresence.get(conversationId) ?? null;
}

export function subscribeCallPresence(listener: () => void): () => void {
  presenceListeners.add(listener);
  return () => presenceListeners.delete(listener);
}

function onCallState(state: CallPresence) {
  if (!state || typeof state.conversationId !== 'string') return;
  if (state.count > 0) callPresence.set(state.conversationId, state);
  else callPresence.delete(state.conversationId);
  presenceListeners.forEach((fn) => fn());
}

function resolveSocketUrl(): string {
  // Static hosting (Cloudflare Pages) has no socket server: the build sets "off".
  if (appEnv.wsUrl === 'off') return '';
  if (appEnv.wsUrl) return appEnv.wsUrl;
  if (typeof window !== 'undefined') return window.location.origin;
  return '';
}

export function getChatSocket(): Socket | null {
  return socket;
}

export function connectChatSocket(userId: string): Socket | null {
  if (typeof window === 'undefined') return null;
  const url = resolveSocketUrl();
  if (!url) return null;

  if (socket?.connected) return socket;

  socket = io(url, {
    transports: ['websocket', 'polling'],
    // Resolved on every (re)connect so a refreshed ID token is used. The server
    // trusts the verified token; the plain userId only counts in demo mode.
    auth: (cb) => {
      void getAuthToken().then((token) => cb(token ? { userId, token } : { userId }));
    },
    autoConnect: true,
  });
  socket.on('call_state', onCallState);

  return socket;
}

export function disconnectChatSocket(): void {
  if (!socket) return;
  try {
    // Avoid noisy "WebSocket is closed before the connection is established"
    // during React Strict Mode effect teardown.
    socket.removeAllListeners();
    if (socket.connected) {
      socket.disconnect();
    } else {
      socket.close();
    }
  } catch {
    /* ignore teardown races */
  }
  socket = null;
  callPresence.clear();
  presenceListeners.forEach((fn) => fn());
}

export function joinChatRoom(conversationId: string): void {
  socket?.emit('join_room', conversationId);
}

export function emitChatMessage(conversationId: string, senderId: string, body: string): void {
  socket?.emit('send_message', { conversationId, senderId, body });
}
