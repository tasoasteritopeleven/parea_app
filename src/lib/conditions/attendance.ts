import type { Event, Group } from '../../types';

export interface Attendance {
  /** People in an active group for this event (each person once). */
  going: number;
  groups: number;
  /** Seats the event still has, when it has a cap. */
  seatsLeft: number | null;
  /** Groups that still need people before they can be confirmed. */
  groupsShort: number;
}

/** Live from the store: it changes as people join or leave, with no refresh. */
export function eventAttendance(event: Pick<Event, 'id' | 'maxParticipants'>, groups: Group[]): Attendance {
  const active = groups.filter((g) => g.eventId === event.id && (g.status === 'pending' || g.status === 'confirmed'));
  const people = new Set(active.flatMap((g) => g.members));
  const going = people.size;
  const seatsLeft = event.maxParticipants > 0 ? Math.max(0, event.maxParticipants - going) : null;
  const groupsShort = active.filter((g) => g.status === 'pending' && g.members.length < g.targetSize).length;
  return { going, groups: active.length, seatsLeft, groupsShort };
}

const KEY = 'nakamas.attendance-seen.v1';
const KEEP = 200;

type Seen = Record<string, { going: number; at: number }>;

function readSeen(): Seen {
  try {
    return JSON.parse(localStorage.getItem(KEY) || '{}') as Seen;
  } catch {
    return {};
  }
}

/**
 * How many joined or left since this person last looked, on this device.
 * The first look records the count and reports no change.
 */
export function attendanceChange(eventId: string, going: number): { delta: number; since: number | null } {
  const seen = readSeen();
  const last = seen[eventId];
  return last ? { delta: going - last.going, since: last.at } : { delta: 0, since: null };
}

/** Remember the count once the person has seen it (call when the panel closes or unmounts). */
export function markAttendanceSeen(eventId: string, going: number, now = Date.now()) {
  try {
    const seen = readSeen();
    seen[eventId] = { going, at: now };
    const entries = Object.entries(seen).sort((a, b) => b[1].at - a[1].at).slice(0, KEEP);
    localStorage.setItem(KEY, JSON.stringify(Object.fromEntries(entries)));
  } catch {
    /* storage blocked: the change line simply stays empty */
  }
}
