/**
 * Selfie check (Φ29) — a short, random, on-device liveness challenge.
 *
 * The camera frames never leave the phone. A face detector (src/lib/faceDetect.ts)
 * turns each frame into a few numbers — how many faces, where, and which way
 * the head points — and this pure state machine decides whether a live person
 * followed two random moves. A printed photo or a still screen cannot turn its
 * head or come closer on cue; a recorded video cannot know the random order.
 *
 * What it is not: a match against your profile photos. That needs a face
 * recognition provider; the stored record (result, method, date) stays the same.
 */

export type Challenge = 'center' | 'left' | 'right' | 'closer';

export interface FaceSample {
  /** ms, increasing. */
  t: number;
  faces: number;
  /** Face width as a share of the frame width (0–1). */
  width?: number;
  /**
   * Head turn from eyes and nose, in raw (not mirrored) camera coordinates:
   * nose offset from the eyes' midpoint ÷ eye distance. Positive = the person
   * turned to *their* left.
   */
  yaw?: number;
}

export type LivenessHint = 'no_face' | 'many_faces' | 'too_far' | 'hold' | null;

export interface LivenessState {
  challenges: Challenge[];
  index: number;
  done: boolean;
  failed: boolean;
  hint: LivenessHint;
  /** 0–1 progress of holding the current move. */
  hold: number;
}

export const LIVENESS = {
  centerYaw: 0.15,
  turnYaw: 0.3,
  minWidth: 0.16,
  closerRatio: 1.25,
  holdCenterMs: 600,
  holdMoveMs: 350,
  lostMs: 1500,
  timeoutMs: 45_000,
} as const;

/** «Look at the camera», then two of the three moves in a random order. */
export function pickChallenges(rand: () => number = Math.random): Challenge[] {
  const moves: Challenge[] = ['left', 'right', 'closer'];
  for (let i = moves.length - 1; i > 0; i--) {
    const j = Math.floor(rand() * (i + 1));
    [moves[i], moves[j]] = [moves[j], moves[i]];
  }
  return ['center', ...moves.slice(0, 2)];
}

/** Head turn from three points (normalized x): both eyes and the nose tip. */
export function yawFromKeypoints(eyeA: { x: number }, eyeB: { x: number }, nose: { x: number }): number | undefined {
  const dist = Math.abs(eyeA.x - eyeB.x);
  if (dist < 1e-3) return undefined;
  return (nose.x - (eyeA.x + eyeB.x) / 2) / dist;
}

export class LivenessCheck {
  private state: LivenessState;
  private startedAt: number | null = null;
  private holdSince: number | null = null;
  private lastSeen: number | null = null;
  private baselineWidth: number | null = null;
  private lastT = -Infinity;

  constructor(challenges: Challenge[]) {
    this.state = { challenges, index: 0, done: false, failed: false, hint: null, hold: 0 };
  }

  get current(): LivenessState {
    return { ...this.state };
  }

  feed(s: FaceSample): LivenessState {
    const st = this.state;
    if (st.done || st.failed || s.t <= this.lastT) return this.current;
    this.lastT = s.t;
    this.startedAt ??= s.t;
    if (s.t - this.startedAt > LIVENESS.timeoutMs) {
      st.failed = true;
      return this.current;
    }

    if (s.faces !== 1) {
      st.hint = s.faces === 0 ? 'no_face' : 'many_faces';
      this.holdSince = null;
      st.hold = 0;
      // Out of frame for too long, or someone else stepped in: start over.
      const lost = s.faces > 1 || (this.lastSeen !== null && s.t - this.lastSeen > LIVENESS.lostMs);
      if (lost && st.index > 0) this.restart();
      return this.current;
    }
    this.lastSeen = s.t;

    const width = s.width ?? 0;
    const yaw = s.yaw;
    if (width < LIVENESS.minWidth) {
      st.hint = 'too_far';
      this.holdSince = null;
      st.hold = 0;
      return this.current;
    }

    const challenge = st.challenges[st.index];
    const ok =
      challenge === 'center'
        ? yaw !== undefined && Math.abs(yaw) < LIVENESS.centerYaw
        : challenge === 'left'
          ? yaw !== undefined && yaw > LIVENESS.turnYaw
          : challenge === 'right'
            ? yaw !== undefined && yaw < -LIVENESS.turnYaw
            : this.baselineWidth !== null && width >= this.baselineWidth * LIVENESS.closerRatio;

    if (!ok) {
      this.holdSince = null;
      st.hold = 0;
      st.hint = null;
      return this.current;
    }

    this.holdSince ??= s.t;
    const need = challenge === 'center' ? LIVENESS.holdCenterMs : LIVENESS.holdMoveMs;
    st.hold = Math.min(1, (s.t - this.holdSince) / need);
    st.hint = st.hold < 1 ? 'hold' : null;
    if (st.hold >= 1) {
      if (challenge === 'center') this.baselineWidth = width;
      st.index += 1;
      st.hold = 0;
      this.holdSince = null;
      if (st.index >= st.challenges.length) st.done = true;
    }
    return this.current;
  }

  private restart() {
    this.state.index = 0;
    this.state.hold = 0;
    this.baselineWidth = null;
    this.holdSince = null;
  }
}
