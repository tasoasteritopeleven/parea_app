/**
 * What a call needs from the outside world: the socket that relays signaling
 * and the STUN/TURN servers. Both fail soft: on static hosting there is no
 * socket server, and the call modal then offers a camera/mic check only.
 */
import type { Socket } from 'socket.io-client';
import { connectChatSocket, getChatSocket } from '../realtime/socket';
import { softCall } from '../../services/softApi';
import { authHeaders } from '../authToken';

const FALLBACK_ICE: RTCIceServer[] = [{ urls: ['stun:stun.l.google.com:19302'] }];

/** The chat socket (it is already in this conversation's room), connected if needed. */
export function callSocket(userId: string | undefined): Socket | null {
  const existing = getChatSocket();
  if (existing) return existing;
  return userId ? connectChatSocket(userId) : null;
}

/** Wait briefly for the socket: a call either goes live or says why not. */
export function waitForSocket(socket: Socket, ms = 5000): Promise<boolean> {
  if (socket.connected) return Promise.resolve(true);
  return new Promise((resolve) => {
    const done = (ok: boolean) => {
      clearTimeout(timer);
      socket.off('connect', onConnect);
      resolve(ok);
    };
    const onConnect = () => done(true);
    const timer = setTimeout(() => done(false), ms);
    socket.on('connect', onConnect);
  });
}

export async function fetchIceServers(): Promise<RTCIceServer[]> {
  const res = await softCall('/api/calls/ice', { headers: await authHeaders() });
  const list = (res?.body as { iceServers?: unknown } | null | undefined)?.iceServers;
  if (!res || res.status !== 200 || !Array.isArray(list) || list.length === 0) return FALLBACK_ICE;
  return list.filter((s): s is RTCIceServer => Boolean(s) && Array.isArray((s as RTCIceServer).urls));
}

export function webRtcSupported(): boolean {
  return typeof window !== 'undefined' && typeof window.RTCPeerConnection === 'function';
}
