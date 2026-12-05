import { describe, expect, it } from 'vitest';
import { LIVENESS, LivenessCheck, pickChallenges, yawFromKeypoints, type Challenge, type FaceSample } from './liveness';

/** Feed `ms` of identical frames, 10 a second, starting at `t`. */
function hold(check: LivenessCheck, t: number, ms: number, frame: Omit<FaceSample, 't'>) {
  let s = check.current;
  const end = t + Math.ceil(ms / 100) * 100;
  for (let x = t; x <= end; x += 100) s = check.feed({ ...frame, t: x });
  return { state: s, t: end + 100 };
}

const face = (yaw: number, width = 0.3) => ({ faces: 1, yaw, width });

describe('selfie liveness (Φ29)', () => {
  it('starts by looking at the camera, then two different random moves', () => {
    const seen = new Set<string>();
    for (let i = 0; i < 50; i++) {
      const c = pickChallenges();
      expect(c[0]).toBe('center');
      expect(c).toHaveLength(3);
      expect(new Set(c).size).toBe(3);
      seen.add(c.slice(1).join(','));
    }
    expect(seen.size).toBeGreaterThan(1); // not always the same order
  });

  it('reads a head turn from eyes and nose', () => {
    expect(yawFromKeypoints({ x: 0.4 }, { x: 0.6 }, { x: 0.5 })).toBeCloseTo(0);
    expect(yawFromKeypoints({ x: 0.4 }, { x: 0.6 }, { x: 0.58 })).toBeCloseTo(0.4);
    expect(yawFromKeypoints({ x: 0.5 }, { x: 0.5 }, { x: 0.5 })).toBeUndefined();
  });

  it('passes a person who follows the moves', () => {
    const check = new LivenessCheck(['center', 'left', 'closer']);
    let r = hold(check, 0, LIVENESS.holdCenterMs, face(0.02));
    expect(r.state.index).toBe(1);
    r = hold(check, r.t, LIVENESS.holdMoveMs, face(0.45));
    expect(r.state.index).toBe(2);
    r = hold(check, r.t, LIVENESS.holdMoveMs, face(0, 0.3 * 1.4));
    expect(r.state.done).toBe(true);
  });

  it('a still photo never turns or comes closer', () => {
    const check = new LivenessCheck(['center', 'right', 'closer']);
    const r = hold(check, 0, 20_000, face(0.01));
    expect(r.state.index).toBe(1);
    expect(r.state.done).toBe(false);
  });

  it('a move in the wrong direction does not count', () => {
    const check = new LivenessCheck(['center', 'right', 'left'] as Challenge[]);
    let r = hold(check, 0, LIVENESS.holdCenterMs, face(0));
    r = hold(check, r.t, 2000, face(0.5)); // turned left when asked right
    expect(r.state.index).toBe(1);
  });

  it('starts over if the face is lost for long or a second face appears, and says why', () => {
    const check = new LivenessCheck(['center', 'left', 'right']);
    let r = hold(check, 0, LIVENESS.holdCenterMs, face(0));
    expect(r.state.index).toBe(1);
    r = hold(check, r.t, LIVENESS.lostMs + 200, { faces: 0 });
    expect(r.state.hint).toBe('no_face');
    expect(r.state.index).toBe(0);
    r = hold(check, r.t, LIVENESS.holdCenterMs, face(0));
    expect(check.feed({ t: r.t, faces: 2 }).hint).toBe('many_faces');
    expect(check.current.index).toBe(0);
    expect(check.feed({ t: r.t + 100, faces: 1, yaw: 0, width: 0.05 }).hint).toBe('too_far');
  });

  it('gives up after the time limit and ignores frames out of order', () => {
    const check = new LivenessCheck(['center', 'left', 'right']);
    check.feed({ t: 1000, ...face(0) });
    expect(check.feed({ t: 500, ...face(0) }).index).toBe(0);
    expect(check.feed({ t: 1000 + LIVENESS.timeoutMs + 1, ...face(0) }).failed).toBe(true);
  });
});
