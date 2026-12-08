/**
 * Group calls (Φ29) — one WebRTC connection per pair of people ("mesh"),
 * negotiated with the «perfect negotiation» pattern so either side may speak
 * first without deadlock. Media goes browser to browser; the server only
 * relays the short connection messages (server.ts, server/calls.ts).
 *
 * Framework-free on purpose: the call modal drives it and renders snapshots.
 */
import type { Socket } from 'socket.io-client';

export type CallMode = 'video' | 'audio';
export type PeerState = 'connecting' | 'connected' | 'reconnecting' | 'failed';
export type CallStatus = 'joining' | 'live' | 'full' | 'not_member' | 'ended';

export interface RemotePeer {
  peerId: string;
  userId: string;
  stream: MediaStream | null;
  state: PeerState;
}

export interface CallSnapshot {
  status: CallStatus;
  peers: RemotePeer[];
}

type Signal =
  | { description: RTCSessionDescriptionInit }
  | { candidate: RTCIceCandidateInit };

interface Link {
  pc: RTCPeerConnection;
  userId: string;
  polite: boolean;
  makingOffer: boolean;
  ignoreOffer: boolean;
  restarted: boolean;
  stream: MediaStream | null;
  state: PeerState;
}

export interface MeshCallOptions {
  socket: Socket;
  conversationId: string;
  mode: CallMode;
  /** null = listen only (no camera/mic permission): you still see and hear the others. */
  localStream: MediaStream | null;
  iceServers: RTCIceServer[];
  onUpdate: (snapshot: CallSnapshot) => void;
}

export class MeshCall {
  private links = new Map<string, Link>();
  private status: CallStatus = 'joining';
  private readonly o: MeshCallOptions;
  private readonly offs: (() => void)[] = [];

  constructor(options: MeshCallOptions) {
    this.o = options;
  }

  start(): void {
    const { socket } = this.o;
    const on = <T,>(event: string, fn: (data: T) => void) => {
      socket.on(event, fn as never);
      this.offs.push(() => socket.off(event, fn as never));
    };
    const mine = (d: { conversationId?: string } | null | undefined) => d?.conversationId === this.o.conversationId;

    on<{ conversationId: string; peers: { peerId: string; userId: string }[] }>('call_peers', (d) => {
      if (!mine(d)) return;
      this.status = 'live';
      for (const p of d.peers) this.link(p.peerId, p.userId);
      this.emit();
    });
    on<{ conversationId: string; peerId: string; userId: string }>('call_peer_joined', (d) => {
      if (!mine(d)) return;
      this.link(d.peerId, d.userId);
      this.emit();
    });
    on<{ conversationId: string; peerId: string }>('call_peer_left', (d) => {
      if (!mine(d)) return;
      this.drop(d.peerId);
      this.emit();
    });
    on<{ conversationId: string; from: string; userId: string; signal: Signal }>('call_signal', (d) => {
      if (!mine(d)) return;
      void this.onSignal(d.from, d.userId, d.signal);
    });
    on<{ conversationId: string; reason: string }>('call_error', (d) => {
      if (!mine(d)) return;
      this.status = d.reason === 'full' ? 'full' : 'not_member';
      this.emit();
    });
    // After a network blip the socket gets a new id: start fresh with everyone.
    on<void>('connect', () => {
      if (this.status === 'ended') return;
      for (const id of [...this.links.keys()]) this.drop(id);
      this.join();
    });
    if (socket.connected) this.join();
  }

  stop(): void {
    if (this.status === 'ended') return;
    this.status = 'ended';
    this.o.socket.emit('call_leave', { conversationId: this.o.conversationId });
    for (const id of [...this.links.keys()]) this.drop(id);
    this.offs.splice(0).forEach((off) => off());
  }

  snapshot(): CallSnapshot {
    return {
      status: this.status,
      peers: [...this.links.entries()].map(([peerId, l]) => ({ peerId, userId: l.userId, stream: l.stream, state: l.state })),
    };
  }

  private join() {
    // Signaling room is independent of the text transport (Firebase chat never
    // emits join_room). Reconnects run the same pair again.
    this.o.socket.emit('join_room', this.o.conversationId);
    this.o.socket.emit('call_join', { conversationId: this.o.conversationId, mode: this.o.mode });
  }

  private emit() {
    this.o.onUpdate(this.snapshot());
  }

  private send(to: string, signal: Signal) {
    this.o.socket.emit('call_signal', { conversationId: this.o.conversationId, to, signal });
  }

  private link(peerId: string, userId: string): Link {
    const existing = this.links.get(peerId);
    if (existing) return existing;
    const pc = new RTCPeerConnection({ iceServers: this.o.iceServers });
    const myId = this.o.socket.id ?? '';
    const l: Link = { pc, userId, polite: myId < peerId, makingOffer: false, ignoreOffer: false, restarted: false, stream: null, state: 'connecting' };
    this.links.set(peerId, l);

    const local = this.o.localStream;
    if (local && local.getTracks().length > 0) {
      for (const track of local.getTracks()) pc.addTrack(track, local);
      if (this.o.mode === 'video' && local.getVideoTracks().length === 0) pc.addTransceiver('video', { direction: 'recvonly' });
    } else {
      pc.addTransceiver('audio', { direction: 'recvonly' });
      if (this.o.mode === 'video') pc.addTransceiver('video', { direction: 'recvonly' });
    }

    pc.onnegotiationneeded = async () => {
      try {
        l.makingOffer = true;
        await pc.setLocalDescription();
        if (pc.localDescription) this.send(peerId, { description: pc.localDescription.toJSON() });
      } catch {
        /* the next negotiationneeded retries */
      } finally {
        l.makingOffer = false;
      }
    };
    pc.onicecandidate = ({ candidate }) => {
      if (candidate) this.send(peerId, { candidate: candidate.toJSON() });
    };
    pc.ontrack = (ev) => {
      l.stream = ev.streams[0] ?? l.stream ?? new MediaStream();
      if (!ev.streams[0]) l.stream.addTrack(ev.track);
      this.emit();
    };
    pc.onconnectionstatechange = () => {
      const s = pc.connectionState;
      if (s === 'connected') {
        l.state = 'connected';
      } else if (s === 'disconnected') {
        l.state = 'reconnecting';
      } else if (s === 'failed') {
        // One ICE restart (new network paths) before giving up on this person.
        if (!l.restarted) {
          l.restarted = true;
          l.state = 'reconnecting';
          pc.restartIce();
        } else {
          l.state = 'failed';
        }
      }
      this.emit();
    };
    return l;
  }

  private async onSignal(from: string, userId: string, signal: Signal) {
    const l = this.link(from, userId);
    const { pc } = l;
    try {
      if ('description' in signal && signal.description) {
        const description = signal.description;
        const collision = description.type === 'offer' && (l.makingOffer || pc.signalingState !== 'stable');
        l.ignoreOffer = !l.polite && collision;
        if (l.ignoreOffer) return;
        await pc.setRemoteDescription(description); // the polite side rolls back implicitly
        if (description.type === 'offer') {
          await pc.setLocalDescription();
          if (pc.localDescription) this.send(from, { description: pc.localDescription.toJSON() });
        }
      } else if ('candidate' in signal && signal.candidate) {
        try {
          await pc.addIceCandidate(signal.candidate);
        } catch (err) {
          if (!l.ignoreOffer) throw err;
        }
      }
    } catch {
      l.state = 'reconnecting';
      this.emit();
    }
  }

  private drop(peerId: string) {
    const l = this.links.get(peerId);
    if (!l) return;
    l.pc.onnegotiationneeded = null;
    l.pc.onicecandidate = null;
    l.pc.ontrack = null;
    l.pc.onconnectionstatechange = null;
    l.pc.close();
    this.links.delete(peerId);
  }
}
