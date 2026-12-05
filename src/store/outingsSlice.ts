/**
 * Group outings slice (Φ27) — spread into the main store. Everything here is
 * the competitive-analysis plan as behaviour: door check-in, graduated
 * consequences with appeals, waitlists and seat transfer, the vibe quiz,
 * friend invites answered without an account, «Συνάντηση πριν», group
 * tickets, organizer calendars, small outings and selfie checks.
 *
 * Rules that protect people live here, not in the UI:
 *  - only the host (or, with no host, a member) checks others in, and only
 *    members; a ticket code expires every 30 s;
 *  - absences count only if at least two people were checked in, so one
 *    person cannot mark a whole group absent;
 *  - leaving late counts only if the seat stays empty — a waitlist hand-over
 *    is free;
 *  - an upheld appeal gives the reliability points back.
 */
import type { Event, Group, User } from '../types';
import type {
  GenderIdentity,
  GroupGenderMode,
  InviteResponse,
  PlanInvite,
  SeeAgainPick,
  TicketReservation,
  Strike,
  StrikeKind,
  VibeProfile,
} from '../types/outings';
import { matchCheckInCode, parseCheckInPayload, checkInCode, checkInWindow } from '../lib/checkIn';
import { ATTENDED_RELIABILITY, STRIKE_RELIABILITY, standingFor } from '../lib/consequences';
import { canJoinGroup as gateJoinGroup, fitsGenderMode, groupCodeFor, type JoinGate } from '../lib/outings';
import { getEventDateRange } from '../lib/eventCalendarExport';
import { activeTicketPartner, settleReservation } from '../services/ticketPartner';
import { coversFor } from '../lib/planCovers';
import { MINI_OUTING_COVERS } from '../lib/eventCover';
import { placeForArea } from '../lib/miniOutings';
import { mockPlanInvites, mockSeeAgainPicks, mockStrikes } from '../data/mockOutings';
import { fetchInviteResponses, newHostKey, newInviteId, publishInvite } from '../services/invitesApi';
import { fetchSeeAgainMatches, submitSeeAgainPicks } from '../services/seeAgainApi';
import { ensureGroupRoom, readGroupRoom, syncGroupAdmission } from '../services/chatRoomsApi';
import {
  cancelGroupHold,
  cancelVenueHold,
  createVenueHold,
  linkHoldToGroup,
  payHoldByHostKey,
  payHoldShare,
  readHoldAsHost,
  readHoldAsMember,
  type MemberHoldViewDto,
} from '../services/ticketHoldsApi';
import { countAction } from '../lib/loyaltyMetrics';
import { matchKey, mutualAmong, type SeeAgainMatch } from '../lib/seeAgainCore';
import { decodeReplyFragment, inviteShareUrl, newReplyToken, type InviteCard, type InviteReply } from '../lib/inviteCard';
import { withoutMemberVote } from '../lib/dateAcceptance';

/** Check-in opens 2 h before the start and closes 6 h after it (demo mode: always open). */
export const CHECKIN_OPENS_BEFORE_MS = 2 * 3_600_000;
export const CHECKIN_CLOSES_AFTER_MS = 6 * 3_600_000;
/** Leaving a confirmed group this close to the start counts as a late cancel. */
export const LATE_CANCEL_MS = 24 * 3_600_000;

export interface CheckInResult {
  ok: boolean;
  userId?: string;
  already?: boolean;
  reason?: 'not_found' | 'not_door' | 'closed' | 'window' | 'bad_code' | 'expired' | 'wrong_group' | 'not_member';
  el: string;
  en: string;
}

export interface CloseCheckInResult {
  ok: boolean;
  arrived: number;
  noShows: number;
  el: string;
  en: string;
}

export type MiniOutingKind = 'coffee' | 'walk' | 'run' | 'drink';

export interface MiniOutingInput {
  kind: MiniOutingKind;
  title?: string;
  date: string;
  time: string;
  area: string;
  exactLocation?: string;
  size: number;
  genderMode?: GroupGenderMode;
  note?: string;
  lat?: number;
  lng?: number;
}

export interface OutingsSlice {
  strikes: Strike[];
  planInvites: PlanInvite[];
  followedOrganizerIds: string[];
  /** «Ενημέρωσέ με» for Gov.gr Wallet — interest only, nothing else is stored. */
  govWalletInterest: boolean;
  /**
   * «Ξανά μαζί» marks. With a server: mine only (the server keeps everyone's
   * and returns matches). In the demo: mine plus seeded marks of others.
   */
  seeAgainPicks: SeeAgainPick[];

  canJoinGroup: (groupId: string) => JoinGate;
  joinGroupWaitlist: (groupId: string) => boolean;
  leaveGroupWaitlist: (groupId: string) => void;
  isCheckInOpen: (groupId: string) => { open: boolean; demo: boolean; el: string; en: string };
  checkInMember: (groupId: string, input: { code?: string; payload?: string; userId?: string }) => CheckInResult;
  undoCheckIn: (groupId: string, userId: string) => void;
  closeCheckIn: (groupId: string) => CloseCheckInResult;
  recordStrike: (userId: string, kind: StrikeKind, ctx?: { groupId?: string; eventId?: string }) => string;
  appealStrike: (strikeId: string, text: string) => boolean;
  decideAppeal: (strikeId: string, accept: boolean) => void;
  setVibe: (vibe: VibeProfile | null) => void;
  setGenderIdentity: (gender: GenderIdentity | undefined) => void;
  setGroupGenderMode: (groupId: string, mode: GroupGenderMode) => boolean;
  createPlanInvite: (groupId: string, coverId?: string) => string | null;
  setPlanInviteCover: (inviteId: string, coverId: string) => void;
  respondToPlanInvite: (inviteId: string, name: string, status: InviteResponse['status']) => InviteResponse | null;
  /** Φ29 — the public card for this invite (area only, counts only), or null. */
  planInviteCard: (inviteId: string) => InviteCard | null;
  /** Φ29 — the link to share: it carries the card, so it opens on any device. */
  planInviteLink: (inviteId: string, origin: string) => string;
  /** Φ28 — publish the invite card to the server so the link opens on other devices. */
  syncPlanInvite: (inviteId: string) => Promise<boolean>;
  /**
   * Φ29 — a guest's answer that came back as a reply link (no server). Counts
   * only on the inviting device and only with the invite's reply token.
   */
  receiveInviteReply: (inviteId: string, hash: string) => InviteReplyOutcome;
  /** Φ28 — fetch answers given on other devices (host only). Returns how many were new or changed. */
  pullInviteResponses: (inviteId: string) => Promise<number>;
  setPreMeet: (groupId: string, venueId: string | null, minutesBefore?: number) => void;
  reserveGroupTickets: (groupId: string) => boolean;
  /**
   * Φ29 — ask the venue itself to hold seats, through a link it confirms
   * (needs the app's server). False when there is no server: the caller then
   * falls back to the demo hold.
   */
  requestVenueHold: (groupId: string) => Promise<'created' | 'offline' | 'denied' | 'conflict' | 'error'>;
  /** Φ29 — the venue's answer, if it came (host's device). */
  pullVenueHold: (groupId: string) => Promise<'pending' | 'confirmed' | 'declined' | 'cancelled' | null>;
  /** Φ29 — the link the host sends to the venue's box office. */
  venueHoldLink: (groupId: string, origin: string) => string | null;
  payTicketShare: (groupId: string) => Promise<boolean>;
  cancelGroupTickets: (groupId: string) => Promise<boolean>;
  toggleFollowOrganizer: (organizerId: string) => void;
  createMiniOuting: (input: MiniOutingInput) => string | null;
  completeSelfieCheck: () => void;
  setGovWalletInterest: (on: boolean) => void;
  /** People from this outing I could mark «Ξανά μαζί» (shared group, not me, not blocked). */
  seeAgainCandidates: (eventId: string) => User[];
  /** My marks for this outing (private). */
  mySeeAgainPicks: (eventId: string) => string[];
  /**
   * Save my private «Ξανά μαζί» marks for an outing. The server decides who
   * matched (nobody's marks ever reach another device); without a server the
   * demo matches on this device. Strangers who match become Nakamas — both
   * chose it.
   */
  pickSeeAgain: (eventId: string, userIds: string[]) => Promise<SeeAgainResult>;
  /** Matches already announced (match keys), so each is told once. */
  seeAgainAnnounced: string[];
  /**
   * Apply matches learned from the server (or the demo): connect, settle
   * pending requests, notify once. Returns the people newly connected.
   */
  applySeeAgainMatches: (matches: SeeAgainMatch[]) => string[];
  /** Ask the server for matches made on other devices (e.g. they answered later). */
  syncSeeAgainMatches: () => Promise<number>;
}

export interface InviteReplyOutcome {
  result: 'recorded' | 'updated' | 'not_here' | 'invalid' | 'closed';
  reply?: InviteReply;
  groupId?: string;
}

export interface SeeAgainResult {
  mutual: string[];
  connected: string[];
  /** 'server': matched for real across devices; 'device': this device only (no API). */
  where: 'server' | 'device';
}

/** The parts of the main store this slice reads and writes. */
interface Host extends OutingsSlice {
  currentUser: User | null;
  users: User[];
  groups: Group[];
  events: Event[];
  demoMode: boolean;
  blockedUserIds: string[];
  commitmentHolds: Record<string, { eventId: string; heldAt: string; amount: number }>;
  connectionRequests: { id: string; fromUserId: string; toUserId: string; message?: string; createdAt: string; status: 'pending' | 'accepted' | 'declined' }[];
  addNotification: (n: Record<string, unknown>) => void;
  logAdminAction: (action: string, targetId?: string, note?: string) => void;
}

type SetFn = (partial: Partial<Host> | ((s: Host) => Partial<Host>)) => void;
type GetFn = () => Host;

export function outingsSeedData() {
  return {
    strikes: mockStrikes.map((s) => ({ ...s, appeal: s.appeal ? { ...s.appeal } : undefined })),
    planInvites: mockPlanInvites.map((i) => ({ ...i, responses: i.responses.map((r) => ({ ...r })) })),
    followedOrganizerIds: [] as string[],
    govWalletInterest: false,
    seeAgainPicks: mockSeeAgainPicks.map((p) => ({ ...p })),
    seeAgainAnnounced: [] as string[],
  };
}

const now = () => Date.now();
const newId = (prefix: string) => `${prefix}_${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`;

/** Change one person everywhere they live (users list + signed-in copy). */
export function patchPerson(state: { users: User[]; currentUser: User | null }, userId: string, patch: (u: User) => Partial<User>) {
  const users = state.users.map((u) => (u.id === userId ? { ...u, ...patch(u) } : u));
  const currentUser =
    state.currentUser && state.currentUser.id === userId ? { ...state.currentUser, ...patch(state.currentUser) } : state.currentUser;
  return { users, currentUser };
}

function clampScore(n: number) {
  return Math.min(100, Math.max(0, Math.round(n)));
}

/** Who confirms arrivals: the host, or any member when the group has no host. */
export function isDoorPerson(group: Group, userId: string | undefined): boolean {
  if (!userId) return false;
  return group.hostId ? group.hostId === userId : group.members.includes(userId);
}

export function eventStartMs(event: Event | undefined): number | null {
  if (!event) return null;
  const range = getEventDateRange(event);
  return range ? range.start.getTime() : null;
}

const MINI_DEFAULTS: Record<MiniOutingKind, { category: string; el: string; duration: string }> = {
  coffee: { category: 'Social', el: 'Καφές', duration: '1h' },
  walk: { category: 'Walking tours', el: 'Βόλτα', duration: '1h 30m' },
  run: { category: 'Sports', el: 'Τρέξιμο', duration: '1h' },
  drink: { category: 'Food & Drink', el: 'Ένα ποτό', duration: '1h 30m' },
};

/** Replace the host's displayed roster with the server's, without changing seats on an uncreated hold. */
export function applyAuthoritativeGroupMembers<T extends { id: string; members: string[] }>(
  groups: T[],
  groupId: string,
  members: string[],
): T[] {
  return groups.map((g) => (g.id === groupId ? { ...g, members: [...members] } : g));
}

/**
 * Apply a hold-conflict roster unless it is an incomplete new room (host-only
 * after create). A verified one-person roster — room already existed, remaining
 * member is the host — is a real last-guest leave and must update seats.
 */
export function shouldApplyHoldRoster(
  localMembers: readonly string[],
  serverMembers: readonly string[],
  opts?: { roomExisted?: boolean; hostId?: string | null },
): boolean {
  if (!serverMembers.length) return false;
  const remaining = [...new Set(serverMembers)];
  if (localMembers.length > 1 && remaining.length === 1) {
    const only = remaining[0];
    return Boolean(opts?.roomExisted && opts.hostId && only === opts.hostId && localMembers.includes(only));
  }
  return true;
}

/** Keep host/venue secrets only when they belong to this hold, not a replacement. */
export function venueSecretsForHold(
  existing: TicketReservation | undefined,
  holdId: string,
): { hostKey?: string; venueKey?: string } {
  const venue = existing?.venue;
  if (!venue || venue.holdId !== holdId) return {};
  return { hostKey: venue.hostKey, venueKey: venue.venueKey };
}

function ticketsFromMemberHold(group: Group, hold: MemberHoldViewDto): TicketReservation {
  const existing = group.tickets;
  const secrets = venueSecretsForHold(existing, hold.id);
  const status: TicketReservation['status'] =
    hold.status === 'pending'
      ? 'awaiting_venue'
      : hold.status === 'confirmed'
        ? 'awaiting_payments'
        : hold.status === 'declined'
          ? 'declined'
          : 'cancelled';
  const next: TicketReservation = {
    id: hold.id,
    provider: 'venue',
    status,
    unitPrice: hold.unitPrice,
    createdAt: existing?.id === hold.id ? existing.createdAt : new Date().toISOString(),
    payments: hold.payments,
    venue: {
      holdId: hold.id,
      ...(secrets.hostKey ? { hostKey: secrets.hostKey } : {}),
      ...(secrets.venueKey ? { venueKey: secrets.venueKey } : {}),
      note: hold.note || undefined,
      decidedAt: hold.decidedAt ?? undefined,
    },
  };
  return settleReservation(next);
}

export function createOutingsSlice(set: SetFn, get: GetFn): OutingsSlice {
  const notifyMe = (
    type: string,
    el: string,
    en: string,
    extra: { groupId?: string; eventId?: string; forUserId?: string } = {},
  ) =>
    get().addNotification({
      type,
      messageGr: el,
      messageEn: en,
      timeGr: 'μόλις τώρα',
      timeEn: 'just now',
      read: false,
      groupId: extra.groupId,
      eventId: extra.eventId,
      forUserId: extra.forUserId,
    });

  return {
    ...outingsSeedData(),

    canJoinGroup: (groupId) => {
      const s = get();
      const group = s.groups.find((g) => g.id === groupId);
      if (!group) return { ok: false, reason: 'cancelled', el: 'Η ομάδα δεν βρέθηκε.', en: 'Group not found.' };
      return gateJoinGroup(s.currentUser, group, { users: s.users, strikes: s.strikes, blockedUserIds: s.blockedUserIds });
    },

    joinGroupWaitlist: (groupId) => {
      const s = get();
      const me = s.currentUser;
      const group = s.groups.find((g) => g.id === groupId);
      if (!me || !group) return false;
      const gate = gateJoinGroup(me, group, { users: s.users, strikes: s.strikes, blockedUserIds: s.blockedUserIds });
      if (gate.reason !== 'full') return false;
      if ((group.waitlist ?? []).includes(me.id)) return true;
      set((st) => ({
        groups: st.groups.map((g) => (g.id === groupId ? { ...g, waitlist: [...(g.waitlist ?? []), me.id] } : g)),
      }));
      notifyMe(
        'group',
        'Μπήκες στη λίστα αναμονής. Αν κάποιος αποχωρήσει, η θέση περνά σε σένα στην ίδια τιμή.',
        'You joined the waitlist. If someone leaves, their seat passes to you at the same price.',
        { groupId, eventId: group.eventId, forUserId: me.id },
      );
      return true;
    },

    leaveGroupWaitlist: (groupId) => {
      const me = get().currentUser;
      if (!me) return;
      set((st) => ({
        groups: st.groups.map((g) => (g.id === groupId ? { ...g, waitlist: (g.waitlist ?? []).filter((id) => id !== me.id) } : g)),
      }));
    },

    isCheckInOpen: (groupId) => {
      const s = get();
      const group = s.groups.find((g) => g.id === groupId);
      if (!group) return { open: false, demo: false, el: 'Η ομάδα δεν βρέθηκε.', en: 'Group not found.' };
      if (group.checkInClosedAt) return { open: false, demo: false, el: 'Το check-in έκλεισε.', en: 'Check-in is closed.' };
      if (s.demoMode) {
        return { open: true, demo: true, el: 'Demo: το check-in είναι ανοιχτό για δοκιμή.', en: 'Demo: check-in is open so you can try it.' };
      }
      const start = eventStartMs(s.events.find((e) => e.id === group.eventId));
      if (start === null) return { open: true, demo: false, el: '', en: '' };
      const t = now();
      if (t < start - CHECKIN_OPENS_BEFORE_MS) {
        return { open: false, demo: false, el: 'Το check-in ανοίγει 2 ώρες πριν την έναρξη.', en: 'Check-in opens 2 hours before the start.' };
      }
      if (t > start + CHECKIN_CLOSES_AFTER_MS) {
        return { open: false, demo: false, el: 'Το check-in έκλεισε 6 ώρες μετά την έναρξη.', en: 'Check-in closed 6 hours after the start.' };
      }
      return { open: true, demo: false, el: '', en: '' };
    },

    checkInMember: (groupId, input) => {
      const s = get();
      const me = s.currentUser;
      const group = s.groups.find((g) => g.id === groupId);
      const fail = (reason: CheckInResult['reason'], el: string, en: string): CheckInResult => ({ ok: false, reason, el, en });
      if (!me || !group) return fail('not_found', 'Η ομάδα δεν βρέθηκε.', 'Group not found.');
      if (!isDoorPerson(group, me.id)) {
        return fail('not_door', 'Το check-in το κάνει ο/η οικοδεσπότης της ομάδας.', 'The group host does the check-in.');
      }
      const open = get().isCheckInOpen(groupId);
      if (!open.open) return fail(group.checkInClosedAt ? 'closed' : 'window', open.el, open.en);

      let userId: string | null = null;
      let method: 'qr' | 'code' | 'manual' = 'manual';
      const t = now();
      if (input.payload) {
        const parsed = parseCheckInPayload(input.payload);
        if (!parsed) return fail('bad_code', 'Αυτό δεν είναι εισιτήριο Nakamas.', 'This is not a Nakamas ticket.');
        if (parsed.groupId !== groupId) return fail('wrong_group', 'Το εισιτήριο είναι για άλλη ομάδα.', 'This ticket is for another group.');
        const w = checkInWindow(t);
        const valid = [w, w - 1].some((win) => checkInCode(groupId, parsed.userId, win) === parsed.code);
        if (!valid) {
          return fail('expired', 'Ο κωδικός έληξε. Ζήτα να ανοίξει ξανά την οθόνη του εισιτηρίου.', 'The code expired. Ask them to reopen their ticket screen.');
        }
        userId = parsed.userId;
        method = 'qr';
      } else if (input.code) {
        userId = matchCheckInCode(groupId, group.members, input.code, t);
        method = 'code';
        if (!userId) return fail('bad_code', 'Ο κωδικός δεν ταιριάζει με κανένα μέλος ή έληξε.', 'The code matches no member, or it expired.');
      } else if (input.userId) {
        userId = input.userId;
        method = 'manual';
      }
      if (!userId || !group.members.includes(userId)) {
        return fail('not_member', 'Το άτομο δεν είναι μέλος της ομάδας.', 'This person is not a member of the group.');
      }
      const person = s.users.find((u) => u.id === userId);
      const firstName = (person?.name ?? '').split(' ')[0] || '';
      if (group.checkIns?.[userId]) {
        return { ok: true, already: true, userId, el: `${firstName}: ήδη μέσα.`, en: `${firstName}: already in.` };
      }
      const at = new Date(t).toISOString();
      set((st) => ({
        groups: st.groups.map((g) => {
          if (g.id !== groupId) return g;
          const checkIns = { ...(g.checkIns ?? {}), [userId!]: { at, by: me.id, method } };
          // The door person is there too.
          if (!checkIns[me.id] && g.members.includes(me.id)) checkIns[me.id] = { at, by: me.id, method: 'manual' };
          return { ...g, checkIns };
        }),
      }));
      countAction('checked_in');
      return { ok: true, userId, el: `Καλώς ήρθες, ${firstName}!`, en: `Welcome, ${firstName}!` };
    },

    undoCheckIn: (groupId, userId) => {
      const s = get();
      const group = s.groups.find((g) => g.id === groupId);
      if (!group || !isDoorPerson(group, s.currentUser?.id) || group.checkInClosedAt) return;
      set((st) => ({
        groups: st.groups.map((g) => {
          if (g.id !== groupId || !g.checkIns?.[userId]) return g;
          const { [userId]: _removed, ...rest } = g.checkIns;
          return { ...g, checkIns: rest };
        }),
      }));
    },

    closeCheckIn: (groupId) => {
      const s = get();
      const me = s.currentUser;
      const group = s.groups.find((g) => g.id === groupId);
      if (!me || !group || !isDoorPerson(group, me.id)) {
        return { ok: false, arrived: 0, noShows: 0, el: 'Μόνο ο/η οικοδεσπότης κλείνει το check-in.', en: 'Only the host closes check-in.' };
      }
      if (group.checkInClosedAt) return { ok: false, arrived: 0, noShows: 0, el: 'Το check-in έχει ήδη κλείσει.', en: 'Check-in is already closed.' };
      const arrivedIds = group.members.filter((m) => group.checkIns?.[m]);
      const absentIds = group.members.filter((m) => !group.checkIns?.[m]);
      const counts = arrivedIds.length >= 2;
      const at = new Date().toISOString();
      let users = s.users;
      let currentUser = s.currentUser;
      for (const id of arrivedIds) {
        ({ users, currentUser } = patchPerson({ users, currentUser }, id, (u) => ({ reliabilityScore: clampScore(u.reliabilityScore + ATTENDED_RELIABILITY) })));
      }
      const newStrikes: Strike[] = [];
      if (counts) {
        for (const id of absentIds) {
          const delta = STRIKE_RELIABILITY.no_show;
          newStrikes.push({ id: newId('st'), userId: id, kind: 'no_show', at, groupId, eventId: group.eventId, reliabilityDelta: delta });
          ({ users, currentUser } = patchPerson({ users, currentUser }, id, (u) => ({ reliabilityScore: clampScore(u.reliabilityScore + delta) })));
        }
      }
      set((st) => ({
        users,
        currentUser,
        strikes: [...st.strikes, ...newStrikes],
        groups: st.groups.map((g) => (g.id === groupId ? { ...g, checkInClosedAt: at } : g)),
      }));
      // Each absent member needs their own Trust Center loop — not only the host.
      if (counts) {
        for (const uid of absentIds) {
          notifyMe(
            'safety',
            'Καταγράφηκε απουσία σου. Δες τι σημαίνει και πώς κάνεις ένσταση στη σελίδα αξιοπιστίας.',
            'An absence was recorded for you. See what it means and how to appeal on the reliability page.',
            { groupId, eventId: group.eventId, forUserId: uid },
          );
        }
      }
      return counts
        ? {
            ok: true,
            arrived: arrivedIds.length,
            noShows: absentIds.length,
            el: `Ήρθαν ${arrivedIds.length}. ${absentIds.length ? `Απουσίες: ${absentIds.length} (με δυνατότητα ένστασης).` : 'Χωρίς απουσίες!'}`,
            en: `${arrivedIds.length} arrived. ${absentIds.length ? `Absences: ${absentIds.length} (they can appeal).` : 'Nobody missing!'}`,
          }
        : {
            ok: true,
            arrived: arrivedIds.length,
            noShows: 0,
            el: 'Επιβεβαιώθηκαν λιγότερα από 2 άτομα, γι’ αυτό δεν καταγράφονται απουσίες.',
            en: 'Fewer than 2 people were confirmed, so no absences are recorded.',
          };
    },

    recordStrike: (userId, kind, ctx) => {
      const delta = STRIKE_RELIABILITY[kind];
      const strike: Strike = { id: newId('st'), userId, kind, at: new Date().toISOString(), reliabilityDelta: delta, ...ctx };
      set((st) => ({
        strikes: [...st.strikes, strike],
        ...patchPerson(st, userId, (u) => ({ reliabilityScore: clampScore(u.reliabilityScore + delta) })),
      }));
      return strike.id;
    },

    appealStrike: (strikeId, text) => {
      const s = get();
      const me = s.currentUser;
      const strike = s.strikes.find((x) => x.id === strikeId);
      const clean = text.trim().slice(0, 600);
      if (!me || !strike || strike.userId !== me.id || strike.appeal || clean.length < 10) return false;
      set((st) => ({
        strikes: st.strikes.map((x) => (x.id === strikeId ? { ...x, appeal: { text: clean, at: new Date().toISOString(), status: 'pending' } } : x)),
      }));
      notifyMe(
        'safety',
        'Η ένστασή σου στάλθηκε. Θα απαντήσουμε μέσα σε 48 ώρες.',
        'Your appeal was sent. We reply within 48 hours.',
        { forUserId: me.id },
      );
      return true;
    },

    decideAppeal: (strikeId, accept) => {
      const s = get();
      const admin = s.currentUser;
      const strike = s.strikes.find((x) => x.id === strikeId);
      if (!admin?.isAdmin || !strike?.appeal || strike.appeal.status !== 'pending') return;
      const decidedAt = new Date().toISOString();
      set((st) => ({
        strikes: st.strikes.map((x) =>
          x.id === strikeId && x.appeal ? { ...x, appeal: { ...x.appeal, status: accept ? 'accepted' : 'rejected', decidedAt, decidedBy: admin.id } } : x,
        ),
        // An upheld appeal gives back exactly what was taken.
        ...(accept ? patchPerson(st, strike.userId, (u) => ({ reliabilityScore: clampScore(u.reliabilityScore - strike.reliabilityDelta) })) : {}),
      }));
      get().logAdminAction(accept ? 'appeal_accepted' : 'appeal_rejected', strike.userId, strike.kind);
      notifyMe(
        'safety',
        accept ? 'Η ένστασή σου έγινε δεκτή.' : 'Η ένστασή σου δεν έγινε δεκτή.',
        accept ? 'Your appeal was upheld.' : 'Your appeal was not upheld.',
        { forUserId: strike.userId },
      );
    },

    setVibe: (vibe) => {
      const me = get().currentUser;
      if (!me) return;
      set((st) => patchPerson(st, me.id, () => ({ vibe: vibe ?? undefined })));
    },

    setGenderIdentity: (gender) => {
      const me = get().currentUser;
      if (!me) return;
      set((st) => patchPerson(st, me.id, () => ({ gender })));
    },

    setGroupGenderMode: (groupId, mode) => {
      const s = get();
      const group = s.groups.find((g) => g.id === groupId);
      if (!group || group.hostId !== s.currentUser?.id) return false;
      if (mode === 'women_nb') {
        const everyoneFits = group.members.every((id) => fitsGenderMode(s.users.find((u) => u.id === id), 'women_nb'));
        if (!everyoneFits) return false;
      }
      set((st) => ({ groups: st.groups.map((g) => (g.id === groupId ? { ...g, genderMode: mode } : g)) }));
      return true;
    },

    createPlanInvite: (groupId, coverId) => {
      const s = get();
      const me = s.currentUser;
      const group = s.groups.find((g) => g.id === groupId);
      if (!me || !group || !group.members.includes(me.id)) return null;
      const existing = s.planInvites.find((i) => i.groupId === groupId && i.hostId === me.id);
      if (existing) {
        if (coverId && coverId !== existing.coverId) get().setPlanInviteCover(existing.id, coverId);
        return existing.id;
      }
      const event = s.events.find((e) => e.id === group.eventId);
      const invite: PlanInvite = {
        id: newInviteId(),
        groupId,
        eventId: group.eventId,
        hostId: me.id,
        coverId: coverId ?? coversFor(event?.category)[0].id,
        createdAt: new Date().toISOString(),
        responses: [],
        hostKey: newHostKey(),
        replyToken: newReplyToken(),
      };
      set((st) => ({ planInvites: [...st.planInvites, invite] }));
      countAction('invite_created');
      return invite.id;
    },

    setPlanInviteCover: (inviteId, coverId) => {
      const me = get().currentUser;
      set((st) => ({
        planInvites: st.planInvites.map((i) => (i.id === inviteId && i.hostId === me?.id ? { ...i, coverId } : i)),
      }));
    },

    respondToPlanInvite: (inviteId, name, status) => {
      const clean = name.replace(/\s+/g, ' ').trim().slice(0, 40);
      const invite = get().planInvites.find((i) => i.id === inviteId);
      if (!invite || clean.length < 2) return null;
      // One answer per name: answering again updates it.
      const existing = invite.responses.find((r) => r.name.toLocaleLowerCase('el') === clean.toLocaleLowerCase('el'));
      const response: InviteResponse = { id: existing?.id ?? newId('r'), name: clean, status, at: new Date().toISOString() };
      set((st) => ({
        planInvites: st.planInvites.map((i) =>
          i.id === inviteId
            ? { ...i, responses: existing ? i.responses.map((r) => (r.id === existing.id ? response : r)) : [...i.responses, response].slice(-50) }
            : i,
        ),
      }));
      const statusEl = status === 'going' ? 'έρχεται' : status === 'maybe' ? 'ίσως' : 'όχι';
      const statusEn = status === 'going' ? 'is going' : status === 'maybe' ? 'maybe' : 'can’t make it';
      get().addNotification({
        type: 'group',
        messageGr: `Ο/Η ${clean} απάντησε στην πρόσκληση (${statusEl}).`,
        messageEn: `${clean} answered your invite (${statusEn}).`,
        timeGr: 'μόλις τώρα',
        timeEn: 'just now',
        read: false,
        groupId: invite.groupId,
        eventId: invite.eventId,
        forUserId: invite.hostId,
      });
      return response;
    },

    planInviteCard: (inviteId) => {
      const s = get();
      const invite = s.planInvites.find((i) => i.id === inviteId);
      const group = invite && s.groups.find((g) => g.id === invite.groupId);
      const event = invite && s.events.find((e) => e.id === invite.eventId);
      if (!invite || !group || !event) return null;
      const host = s.users.find((u) => u.id === invite.hostId) ?? (s.currentUser?.id === invite.hostId ? s.currentUser : null);
      return {
        eventId: event.id,
        eventTitle: event.title,
        date: event.date,
        time: event.time,
        // The area only — never the exact spot or the meeting point.
        area: event.locationArea,
        category: event.category,
        coverId: invite.coverId,
        hostFirstName: (host?.name ?? '').split(' ')[0],
        members: group.members.length,
        targetSize: group.targetSize,
        closed: group.status === 'cancelled' || group.status === 'completed' || event.status === 'cancelled' || Boolean(group.checkInClosedAt),
      };
    },

    planInviteLink: (inviteId, origin) => {
      const invite = get().planInvites.find((i) => i.id === inviteId);
      return inviteShareUrl(origin, inviteId, get().planInviteCard(inviteId), invite?.replyToken);
    },

    syncPlanInvite: async (inviteId) => {
      const s = get();
      const me = s.currentUser;
      let invite = s.planInvites.find((i) => i.id === inviteId);
      if (!me || !invite || invite.hostId !== me.id) return false;
      if (!invite.hostKey || !invite.replyToken) {
        // Invites made before Φ28/Φ29 (and the demo seed) get their keys on first sync.
        const hostKey = invite.hostKey ?? newHostKey();
        const replyToken = invite.replyToken ?? newReplyToken();
        set((st) => ({ planInvites: st.planInvites.map((i) => (i.id === inviteId ? { ...i, hostKey, replyToken } : i)) }));
        invite = { ...invite, hostKey, replyToken };
      }
      const card = get().planInviteCard(inviteId);
      if (!card) return false;
      const ok = await publishInvite(invite.id, card, invite.hostKey!);
      // A failed attempt changes nothing: an invite published earlier is still on the server.
      if (ok) {
        const remoteSyncedAt = new Date().toISOString();
        set((st) => ({ planInvites: st.planInvites.map((i) => (i.id === inviteId ? { ...i, remoteSyncedAt } : i)) }));
      }
      return ok;
    },

    receiveInviteReply: (inviteId, hash) => {
      const decoded = decodeReplyFragment(hash);
      if (!decoded) return { result: 'invalid' };
      const s = get();
      const invite = s.planInvites.find((i) => i.id === inviteId);
      // Only the inviting device holds the invite (and its token).
      if (!invite || !s.currentUser || invite.hostId !== s.currentUser.id) return { result: 'not_here', reply: decoded.reply };
      if (!invite.replyToken || invite.replyToken !== decoded.replyToken) return { result: 'invalid' };
      const card = get().planInviteCard(inviteId);
      if (card?.closed) return { result: 'closed', reply: decoded.reply, groupId: invite.groupId };
      const existed = invite.responses.some((r) => r.name.toLocaleLowerCase('el') === decoded.reply.name.toLocaleLowerCase('el'));
      const saved = get().respondToPlanInvite(inviteId, decoded.reply.name, decoded.reply.status);
      if (!saved) return { result: 'invalid' };
      if (!existed) countAction('invite_answered');
      return { result: existed ? 'updated' : 'recorded', reply: decoded.reply, groupId: invite.groupId };
    },

    pullInviteResponses: async (inviteId) => {
      const s = get();
      const invite = s.planInvites.find((i) => i.id === inviteId);
      if (!s.currentUser || !invite?.hostKey || invite.hostId !== s.currentUser.id) return 0;
      const remote = await fetchInviteResponses(inviteId, invite.hostKey);
      if (!remote) return 0;
      const key = (n: string) => n.toLocaleLowerCase('el');
      // Re-read: the store may have changed while the request was in flight.
      const current = get().planInvites.find((i) => i.id === inviteId);
      if (!current) return 0;
      const changed = remote.filter((r) => {
        const mine = current.responses.find((x) => key(x.name) === key(r.name));
        return !mine || (mine.status !== r.status && mine.at < r.at);
      });
      if (changed.length === 0) return 0;
      for (const r of changed) if (!current.responses.some((x) => key(x.name) === key(r.name))) countAction('invite_answered');
      set((st) => ({
        planInvites: st.planInvites.map((i) => {
          if (i.id !== inviteId) return i;
          const kept = i.responses.filter((x) => !changed.some((r) => key(r.name) === key(x.name)));
          return { ...i, responses: [...kept, ...changed].sort((a, b) => a.at.localeCompare(b.at)).slice(-50) };
        }),
      }));
      const names = changed.map((r) => r.name).join(', ');
      get().addNotification({
        type: 'group',
        messageGr: changed.length === 1 ? `Ο/Η ${names} απάντησε στην πρόσκλησή σου.` : `${changed.length} νέες απαντήσεις στην πρόσκλησή σου: ${names}.`,
        messageEn: changed.length === 1 ? `${names} answered your invite.` : `${changed.length} new answers to your invite: ${names}.`,
        timeGr: 'μόλις τώρα',
        timeEn: 'just now',
        read: false,
        groupId: invite.groupId,
        eventId: invite.eventId,
        forUserId: invite.hostId,
      });
      return changed.length;
    },

    setPreMeet: (groupId, venueId, minutesBefore = 30) => {
      const s = get();
      const me = s.currentUser;
      const group = s.groups.find((g) => g.id === groupId);
      if (!group || !isDoorPerson(group, me?.id)) return;
      set((st) => ({
        groups: st.groups.map((g) =>
          g.id === groupId ? { ...g, preMeet: venueId ? { venueId, minutesBefore: Math.min(90, Math.max(15, minutesBefore)) } : undefined } : g,
        ),
      }));
      if (!venueId || !me) return;
      for (const uid of group.members) {
        if (uid === me.id) continue;
        notifyMe(
          'group',
          'Ορίστηκε συνάντηση πριν την έξοδο — δες λεπτομέρειες στη «Βραδιά μας».',
          'A pre-meet was set — see details on «Our night».',
          { groupId, eventId: group.eventId, forUserId: uid },
        );
      }
    },

    reserveGroupTickets: (groupId) => {
      const s = get();
      const me = s.currentUser;
      const group = s.groups.find((g) => g.id === groupId);
      const event = group ? s.events.find((e) => e.id === group.eventId) : undefined;
      if (!me || !group || !event || !isDoorPerson(group, me.id) || !event.isPaid) return false;
      if (group.tickets && group.tickets.status !== 'cancelled' && group.tickets.status !== 'declined') return false;
      const pct = group.discountUnlocked && event.groupDiscount ? event.groupDiscount.percentage : 0;
      const unitPrice = Math.round(event.price * (1 - pct / 100) * 100) / 100;
      const tickets = activeTicketPartner().reserve({ groupId, eventId: event.id, memberIds: group.members, unitPrice });
      set((st) => ({ groups: st.groups.map((g) => (g.id === groupId ? { ...g, tickets } : g)) }));
      // Fan-out so every member knows to pay their share — not only the host who reserved.
      for (const uid of group.members) {
        notifyMe(
          'group',
          'Κρατήθηκαν θέσεις για όλη την ομάδα. Πλήρωσε το μερίδιό σου στη «Βραδιά μας».',
          'Seats are held for the whole group. Pay your share on «Our night».',
          { groupId, eventId: group.eventId, forUserId: uid },
        );
      }
      return true;
    },

    requestVenueHold: async (groupId) => {
      const s = get();
      const me = s.currentUser;
      const group = s.groups.find((g) => g.id === groupId);
      const event = group ? s.events.find((e) => e.id === group.eventId) : undefined;
      if (!me || !group || !event || !isDoorPerson(group, me.id) || !event.isPaid) return 'error';
      if (group.tickets && group.tickets.status !== 'cancelled' && group.tickets.status !== 'declined') return 'error';
      const pct = group.discountUnlocked && event.groupDiscount ? event.groupDiscount.percentage : 0;
      const unitPrice = Math.round(event.price * (1 - pct / 100) * 100) / 100;
      const hostKey = newHostKey();
      const admission = await syncGroupAdmission(groupId, me.id, group.members);
      const created = await createVenueHold(
        {
          eventTitle: event.title,
          date: event.date,
          time: event.time,
          area: event.locationArea,
          seats: group.members.length,
          unitPrice,
          hostFirstName: me.name.split(' ')[0],
        },
        hostKey,
        { groupId, me: me.id },
      );
      if (created.ok === false) {
        if (created.reason === 'conflict') {
          let members = created.members;
          if (!members.length) {
            const room = await readGroupRoom(groupId, me.id);
            members = room?.members ?? [];
          }
          if (
            shouldApplyHoldRoster(group.members, members, {
              roomExisted: admission === 'exists',
              hostId: group.hostId,
            })
          ) {
            set((st) => ({ groups: applyAuthoritativeGroupMembers(st.groups, groupId, members) }));
          }
        }
        return created.reason;
      }
      const tickets: TicketReservation = {
        id: created.id,
        provider: 'venue',
        status: 'awaiting_venue',
        unitPrice,
        createdAt: new Date().toISOString(),
        payments: Object.fromEntries(group.members.map((id) => [id, 'pending' as const])),
        venue: { holdId: created.id, hostKey, venueKey: created.venueKey },
      };
      set((st) => ({ groups: st.groups.map((g) => (g.id === groupId ? { ...g, tickets } : g)) }));
      countAction('venue_hold_requested');
      return 'created';
    },

    pullVenueHold: async (groupId) => {
      const s = get();
      const me = s.currentUser;
      const group = s.groups.find((g) => g.id === groupId);
      if (!me || !group || !group.members.includes(me.id)) return null;

      const apply = (tickets: TicketReservation, from: 'pending' | 'confirmed' | 'declined' | 'cancelled') => {
        const before = group.tickets?.status;
        set((st) => ({
          groups: st.groups.map((g) => (g.id === groupId ? { ...g, tickets } : g)),
        }));
        const note = tickets.venue?.note ? ` «${tickets.venue.note}»` : '';
        if (from === 'confirmed' && before !== 'awaiting_payments' && before !== 'issued') {
          notifyMe(
            'group',
            `Ο χώρος επιβεβαίωσε τις θέσεις της ομάδας.${note} Σημείωσε στη «Βραδιά μας» όταν πληρώσεις.`,
            `The venue confirmed the group's seats.${note} Mark it on «Our night» when you pay.`,
            { groupId, eventId: group.eventId, forUserId: me.id },
          );
        } else if (from === 'declined' && before !== 'declined') {
          notifyMe(
            'group',
            `Ο χώρος δεν μπορεί να κρατήσει θέσεις.${note} Μπορείς να ζητήσεις ξανά.`,
            `The venue cannot hold seats.${note} You can ask again.`,
            { groupId, eventId: group.eventId, forUserId: me.id },
          );
        } else if (from === 'cancelled' && before && before !== 'cancelled') {
          notifyMe(
            'group',
            'Η κράτηση εισιτηρίων ακυρώθηκε — δες λεπτομέρειες στη «Βραδιά μας».',
            'The ticket hold was cancelled — see details on «Our night».',
            { groupId, eventId: group.eventId, forUserId: me.id },
          );
        }
        return from;
      };

      const memberHold = await readHoldAsMember(groupId, me.id);
      if (memberHold) {
        return apply(ticketsFromMemberHold(group, memberHold), memberHold.status);
      }

      const venue = group.tickets?.venue;
      if (!group.tickets || !venue?.hostKey || group.tickets.status !== 'awaiting_venue') return null;
      const hold = await readHoldAsHost(venue.holdId, venue.hostKey);
      if (!hold || hold.status === 'pending' || hold.status === 'cancelled') return hold?.status === 'pending' ? 'pending' : null;
      const confirmed = hold.status === 'confirmed';
      const tickets: TicketReservation = {
        ...group.tickets,
        status: confirmed ? 'awaiting_payments' : 'declined',
        venue: { ...venue, note: hold.note || undefined, decidedAt: hold.decidedAt ?? undefined },
      };
      return apply(tickets, confirmed ? 'confirmed' : 'declined');
    },

    venueHoldLink: (groupId, origin) => {
      const venue = get().groups.find((g) => g.id === groupId)?.tickets?.venue;
      return venue?.venueKey ? `${origin}/venue/${venue.holdId}#k=${encodeURIComponent(venue.venueKey)}` : null;
    },

    payTicketShare: async (groupId) => {
      const me = get().currentUser;
      if (!me) return false;
      const before = get().groups.find((g) => g.id === groupId);
      if (!before?.tickets || before.tickets.status !== 'awaiting_payments' || !(me.id in before.tickets.payments)) return false;

      if (before.tickets.provider === 'venue') {
        const holdId = before.tickets.venue?.holdId ?? before.tickets.id;
        const hostKey = before.tickets.venue?.hostKey;
        let paid = await payHoldShare(groupId, me.id, holdId);
        if (paid === 'mismatch') {
          await get().pullVenueHold(groupId);
          return false;
        }
        if ((paid === 'error' || paid === 'unavailable') && hostKey) {
          const linked = await linkHoldToGroup(holdId, hostKey, groupId, me.id);
          if (linked !== 'unavailable' && linked !== 'error') paid = await payHoldShare(groupId, me.id, holdId);
          else if (linked === 'error') {
            const legacy = await payHoldByHostKey(holdId, hostKey, me.id);
            if (legacy === 'unavailable' || legacy === false) return false;
            set((st) => ({
              groups: st.groups.map((g) => {
                if (g.id !== groupId || !g.tickets || g.tickets.status !== 'awaiting_payments') return g;
                return { ...g, tickets: settleReservation({ ...g.tickets, payments: { ...g.tickets.payments, [me.id]: 'paid' } }) };
              }),
            }));
            paid = null;
          } else return false;
        }
        if (paid === 'unavailable' || paid === 'error') return false;
        if (paid && typeof paid !== 'string') {
          set((st) => ({
            groups: st.groups.map((g) => (g.id === groupId ? { ...g, tickets: ticketsFromMemberHold(g, paid) } : g)),
          }));
        }
      } else {
        set((st) => ({
          groups: st.groups.map((g) => {
            if (g.id !== groupId || !g.tickets || g.tickets.status !== 'awaiting_payments' || !(me.id in g.tickets.payments)) return g;
            return { ...g, tickets: settleReservation({ ...g.tickets, payments: { ...g.tickets.payments, [me.id]: 'paid' } }) };
          }),
        }));
      }

      const after = get().groups.find((g) => g.id === groupId);
      if (before.tickets.status === 'awaiting_payments' && after?.tickets?.status === 'issued' && after.members.length) {
        for (const uid of after.members) {
          notifyMe(
            'group',
            'Τα εισιτήρια της ομάδας εκδόθηκαν — δες τα στη «Βραδιά μας».',
            'Group tickets were issued — see them on «Our night».',
            { groupId, eventId: after.eventId, forUserId: uid },
          );
        }
      } else if (
        before.tickets.status === 'awaiting_payments' &&
        after?.tickets?.status === 'awaiting_payments' &&
        after.hostId &&
        after.hostId !== me.id
      ) {
        const paidCount = Object.values(after.tickets.payments).filter((p) => p === 'paid').length;
        const total = Object.keys(after.tickets.payments).length;
        const payer = me.name.split(' ')[0] || 'Nakamas';
        notifyMe(
          'group',
          `Ο/Η ${payer} πλήρωσε το μερίδιό του (${paidCount}/${total}) — δες τη «Βραδιά μας».`,
          `${payer} paid their share (${paidCount}/${total}) — see «Our night».`,
          { groupId, eventId: after.eventId, forUserId: after.hostId },
        );
      }
      return after?.tickets?.payments[me.id] === 'paid';
    },

    cancelGroupTickets: async (groupId) => {
      const s = get();
      const me = s.currentUser;
      const group = s.groups.find((g) => g.id === groupId);
      if (!group?.tickets || !isDoorPerson(group, me?.id) || group.tickets.status === 'issued') return false;
      const venue = group.tickets.venue;
      if (venue) {
        const byKey = venue.hostKey ? await cancelVenueHold(venue.holdId, venue.hostKey) : null;
        if (byKey !== true) {
          const byHost = me ? await cancelGroupHold(groupId, me.id, venue.holdId) : 'error';
          if (byHost === 'mismatch') {
            await get().pullVenueHold(groupId);
            return false;
          }
          if (byHost !== 'ok') return false;
        }
      }
      set((st) => ({
        groups: st.groups.map((g) => (g.id === groupId && g.tickets ? { ...g, tickets: { ...g.tickets, status: 'cancelled' } } : g)),
      }));
      for (const uid of group.members) {
        notifyMe(
          'group',
          'Η κράτηση εισιτηρίων ακυρώθηκε — δες λεπτομέρειες στη «Βραδιά μας».',
          'The ticket hold was cancelled — see details on «Our night».',
          { groupId, eventId: group.eventId, forUserId: uid },
        );
      }
      return true;
    },

    toggleFollowOrganizer: (organizerId) => {
      const wasFollowing = get().followedOrganizerIds.includes(organizerId);
      set((st) => ({
        followedOrganizerIds: wasFollowing
          ? st.followedOrganizerIds.filter((id) => id !== organizerId)
          : [...st.followedOrganizerIds, organizerId],
      }));
      if (!wasFollowing) {
        const me = get().currentUser;
        if (!me) return;
        get().addNotification({
          type: 'system',
          messageGr: 'Ακολουθείς πλέον αυτόν τον διοργανωτή — θα βλέπεις τις νέες του εκδηλώσεις στην εξερεύνηση.',
          messageEn: 'You now follow this organizer — their new events show up as you explore.',
          timeGr: 'μόλις τώρα',
          timeEn: 'just now',
          read: false,
          forUserId: me.id,
        });
      }
    },

    createMiniOuting: (input) => {
      const s = get();
      const me = s.currentUser;
      if (!me) return null;
      const standing = standingFor(s.strikes, me.id);
      if (standing.level === 'paused' || standing.level === 'review') return null;
      const d = MINI_DEFAULTS[input.kind];
      const area = input.area.trim() || 'Athens';
      const place = placeForArea(area);
      const eventId = `mo${Date.now()}`;
      const groupId = `g-${eventId}`;
      const genderMode: GroupGenderMode = input.genderMode === 'women_nb' && fitsGenderMode(me, 'women_nb') ? 'women_nb' : 'mixed';
      const event: Event = {
        id: eventId,
        title: (input.title?.trim() || `${d.el} · ${place?.el ?? area.split(',')[0]}`).slice(0, 80),
        category: d.category,
        description: (input.note?.trim() || 'Μικρή έξοδος χωρίς εκδήλωση, για να γνωριστούμε.').slice(0, 300),
        date: input.date,
        time: input.time,
        duration: d.duration,
        locationArea: area,
        exactLocation: input.exactLocation?.trim() || undefined,
        lat: input.lat ?? place?.lat,
        lng: input.lng ?? place?.lng,
        isPaid: false,
        price: 0,
        organizerId: me.id,
        kind: 'mini_outing',
        safetyLevel: 'low',
        // Same trust rules as events: members need a confirmed phone.
        minTrustTierAccess: '2_confirmed',
        maxParticipants: Math.min(6, Math.max(2, input.size)),
        tags: ['mini outing', input.kind],
        imageUrl: MINI_OUTING_COVERS[input.kind],
      };
      const group: Group = {
        id: groupId,
        eventId,
        hostId: me.id,
        members: [me.id],
        pendingMembers: [],
        targetSize: event.maxParticipants,
        status: 'pending',
        discountUnlocked: false,
        isRecruiting: true,
        recruitingNote: input.note?.trim().slice(0, 120) || undefined,
        meetingPoint: input.exactLocation?.trim() || undefined,
        genderMode,
        chatId: `chat_${groupId}`,
      } as Group;
      set((st) => ({ events: [...st.events, event], groups: [...st.groups, group] }));
      void ensureGroupRoom(groupId, me.id);
      return groupId;
    },

    completeSelfieCheck: () => {
      const me = get().currentUser;
      if (!me) return;
      const today = new Date().toISOString().slice(0, 10);
      // Only the result, the method and the date are kept — never the image.
      set((st) => patchPerson(st, me.id, (u) => ({ selfieVerified: true, verifiedVia: { ...(u.verifiedVia ?? {}), selfie: today } })));
    },

    setGovWalletInterest: (on) => set({ govWalletInterest: on }),

    seeAgainCandidates: (eventId) => {
      const s = get();
      const me = s.currentUser;
      if (!me) return [];
      const ids = new Set<string>();
      for (const g of s.groups) {
        if (g.eventId !== eventId || g.status === 'cancelled' || !g.members.includes(me.id)) continue;
        // After a door check-in, only people who were actually there.
        const present = g.checkInClosedAt && g.checkIns?.[me.id] ? g.members.filter((m) => g.checkIns?.[m]) : g.members;
        present.forEach((m) => ids.add(m));
      }
      ids.delete(me.id);
      return [...ids]
        .map((id) => s.users.find((u) => u.id === id))
        .filter((u): u is User => Boolean(u))
        .filter((u) => !s.blockedUserIds.includes(u.id) && !(u.blockedUserIds ?? []).includes(me.id));
    },

    mySeeAgainPicks: (eventId) => {
      const me = get().currentUser;
      return me ? get().seeAgainPicks.filter((p) => p.fromUserId === me.id && p.eventId === eventId).map((p) => p.toUserId) : [];
    },

    pickSeeAgain: async (eventId, userIds) => {
      const me = get().currentUser;
      if (!me) return { mutual: [], connected: [], where: 'device' };
      const allowed = new Set(get().seeAgainCandidates(eventId).map((u) => u.id));
      const chosen = [...new Set(userIds)].filter((id) => allowed.has(id) && id !== me.id);
      const at = new Date().toISOString();
      // The app keeps its own copy of what I picked (the server never returns picks).
      set((st) => ({
        seeAgainPicks: [
          ...st.seeAgainPicks.filter((p) => !(p.fromUserId === me.id && p.eventId === eventId)),
          ...chosen.map((toUserId) => ({ fromUserId: me.id, toUserId, eventId, at })),
        ],
      }));
      if (chosen.length > 0) countAction('see_again_sent');
      const server = await submitSeeAgainPicks(eventId, me.id, chosen);
      const mutual = server ? server.mutual : mutualAmong(get().seeAgainPicks, eventId, me.id, chosen);
      const connected = get().applySeeAgainMatches(mutual.map((userId) => ({ eventId, userId, at })));
      return { mutual, connected, where: server ? 'server' : 'device' };
    },

    applySeeAgainMatches: (matches) => {
      const s = get();
      const me = s.currentUser;
      if (!me) return [];
      const announced = new Set(s.seeAgainAnnounced);
      const fresh = matches.filter(
        (m) => m.userId !== me.id && !announced.has(matchKey(m.eventId, me.id, m.userId)) && !s.blockedUserIds.includes(m.userId),
      );
      if (fresh.length === 0) return [];
      const self = s.users.find((u) => u.id === me.id) ?? me;
      const connected = [...new Set(fresh.map((m) => m.userId))].filter((id) => !self.connections?.includes(id));

      set((st) => {
        let people = { users: st.users, currentUser: st.currentUser };
        for (const id of connected) {
          // Both chose it: they become Nakamas, the same as an accepted request.
          people = patchPerson(people, me.id, (u) => ({ connections: [...new Set([...(u.connections ?? []), id])] }));
          people = patchPerson(people, id, (u) => ({ connections: [...new Set([...(u.connections ?? []), me.id])] }));
        }
        return {
          ...people,
          seeAgainAnnounced: [...st.seeAgainAnnounced, ...fresh.map((m) => matchKey(m.eventId, me.id, m.userId))].slice(-500),
          connectionRequests: st.connectionRequests.map((r) =>
            r.status === 'pending' && connected.some((id) => (r.fromUserId === id && r.toUserId === me.id) || (r.fromUserId === me.id && r.toUserId === id))
              ? { ...r, status: 'accepted' as const }
              : r,
          ),
        };
      });

      for (const m of fresh) {
        countAction('see_again_match');
        const name = (s.users.find((u) => u.id === m.userId)?.name ?? '').split(' ')[0] || '—';
        const title = s.events.find((e) => e.id === m.eventId)?.title ?? '';
        const isNew = connected.includes(m.userId);
        get().addNotification({
          type: 'connection',
          messageGr: isNew
            ? `Ξανά μαζί: εσύ και ο/η ${name} θέλετε να ξαναβγείτε — είστε πλέον Nakamas.`
            : `Ξανά μαζί: και ο/η ${name} θέλει να ξαναβγείτε μετά το «${title}».`,
          messageEn: isNew
            ? `Again together: you and ${name} both want to meet again — you are now Nakamas.`
            : `Again together: ${name} would like to meet again too, after «${title}».`,
          timeGr: 'μόλις τώρα',
          timeEn: 'just now',
          read: false,
          eventId: m.eventId,
          forUserId: me.id,
        });
      }
      return connected;
    },

    syncSeeAgainMatches: async () => {
      const me = get().currentUser;
      if (!me) return 0;
      const matches = await fetchSeeAgainMatches(me.id);
      if (!matches || get().currentUser?.id !== me.id) return 0;
      const before = get().seeAgainAnnounced.length;
      get().applySeeAgainMatches(matches);
      return get().seeAgainAnnounced.length - before;
    },
  };
}

/**
 * Seat hand-over when someone leaves (DICE, adapted): the first person on the
 * waitlist who may join takes the seat at face value, and the group keeps its
 * discount because it stays full. Pure, so leaveGroup and tests share it.
 */
export function handOverSeat(
  group: Group,
  leaverId: string,
  ctx: { users: User[]; strikes: Strike[]; blockedUserIds: string[]; price: number },
): { group: Group; toUserId: string | null; newHostId: string | null } {
  const wasFull = group.members.length >= group.targetSize;
  const members = group.members.filter((m) => m !== leaverId);
  const dropped = withoutMemberVote(group, leaverId);
  const base: Group = { ...dropped, members, waitlist: (group.waitlist ?? []).filter((id) => id !== leaverId) };
  /** Keep door/check-in/tickets usable — never leave a zombie hostId after the host leaves. */
  const withHost = (g: Group, prefer?: string | null): { group: Group; newHostId: string | null } => {
    if (g.hostId !== leaverId) return { group: g, newHostId: null };
    const next = (prefer && g.members.includes(prefer) ? prefer : undefined) ?? g.members[0];
    if (!next) return { group: { ...g, hostId: undefined }, newHostId: null };
    return { group: { ...g, hostId: next }, newHostId: next };
  };
  if (!wasFull || !base.waitlist?.length) {
    const handed = withHost(base);
    return { group: handed.group, toUserId: null, newHostId: handed.newHostId };
  }
  for (const candidateId of base.waitlist) {
    const candidate = ctx.users.find((u) => u.id === candidateId);
    const gate = gateJoinGroup(candidate, base, { users: ctx.users, strikes: ctx.strikes, blockedUserIds: [] });
    if (!gate.ok) continue;
    const payments = base.tickets?.payments;
    const tickets =
      base.tickets && payments && base.tickets.status === 'awaiting_payments'
        ? {
            ...base.tickets,
            payments: Object.fromEntries([...Object.entries(payments).filter(([id]) => id !== leaverId), [candidateId, 'pending' as const]]),
          }
        : base.tickets;
    const nextGroup: Group = {
      ...base,
      members: [...members, candidateId],
      waitlist: base.waitlist.filter((id) => id !== candidateId),
      lastTransfer: { fromUserId: leaverId, toUserId: candidateId, at: new Date().toISOString(), price: ctx.price },
      tickets,
    };
    const handed = withHost(nextGroup, candidateId);
    return { group: handed.group, toUserId: candidateId, newHostId: handed.newHostId };
  }
  const handed = withHost(base);
  return { group: handed.group, toUserId: null, newHostId: handed.newHostId };
}

/** The group's code once its discount unlocks (Partiful / Luma, adapted). */
export function withGroupCode(group: Group): Group {
  return group.discountUnlocked && !group.code ? { ...group, code: groupCodeFor(group.id) } : group;
}
