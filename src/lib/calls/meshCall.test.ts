import { describe, expect, it } from 'vitest';
import { MeshCall } from './meshCall';
import type { Socket } from 'socket.io-client';

function fakeSocket() {
  const emitted: { event: string; data: unknown }[] = [];
  const handlers = new Map<string, (...args: unknown[]) => void>();
  const socket = {
    id: 's1',
    connected: true,
    on: (event: string, fn: (...args: unknown[]) => void) => {
      handlers.set(event, fn);
      return socket;
    },
    off: (event: string) => {
      handlers.delete(event);
      return socket;
    },
    emit: (event: string, data?: unknown) => {
      emitted.push({ event, data });
      return socket;
    },
  };
  return { socket: socket as unknown as Socket, emitted, handlers };
}

describe('MeshCall signaling', () => {
  it('joins the chat room then the call, including after reconnect', () => {
    const { socket, emitted, handlers } = fakeSocket();
    const call = new MeshCall({
      socket,
      conversationId: 'g-nn1',
      mode: 'video',
      localStream: null,
      iceServers: [],
      onUpdate: () => undefined,
    });
    call.start();
    expect(emitted.map((e) => e.event)).toEqual(['join_room', 'call_join']);
    expect(emitted[0]?.data).toBe('g-nn1');
    expect(emitted[1]?.data).toEqual({ conversationId: 'g-nn1', mode: 'video' });

    emitted.length = 0;
    handlers.get('connect')?.();
    expect(emitted.map((e) => e.event)).toEqual(['join_room', 'call_join']);
    call.stop();
  });
});
