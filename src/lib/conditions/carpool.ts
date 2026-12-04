import type { Event, Group, User } from '../../types';
import { assessVenueParking } from './transport';

export interface CarpoolOffer {
  driverId: string;
  driverName: string;
  driverPhotoUrl?: string;
  seatsTotal: number;
  riderIds: string[];
  pickupArea?: string;
  groupId?: string;
  updatedAt: string;
  /** True when derived as a realistic default from a group member on an outdoor/car-heavy event. */
  seeded?: boolean;
}

interface PersistedEventCarpool {
  offers: CarpoolOffer[];
  /** Seeded driver IDs explicitly modified or removed by user actions so edits persist cleanly. */
  dismissedSeedDriverIds?: string[];
}

const STORAGE_KEY = 'nakamas.carpool.v1';
export const CARPOOL_UPDATED_EVENT = 'nakamas:carpool-updated';

function readStore(): Record<string, PersistedEventCarpool> {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw) as Record<string, PersistedEventCarpool>;
    return parsed && typeof parsed === 'object' ? parsed : {};
  } catch {
    return {};
  }
}

function writeStore(next: Record<string, PersistedEventCarpool>): void {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(next));
    if (typeof window !== 'undefined') {
      window.dispatchEvent(new CustomEvent(CARPOOL_UPDATED_EVENT));
    }
  } catch {
    /* ignore quota errors */
  }
}

function normalize(value: string): string {
  return value
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase();
}

const SEED_CARPOOL_AREAS = ['Αμπελόκηποι', 'Χαλάνδρι', 'Παγκράτι', 'Μαρούσι', 'Νέα Σμύρνη'];

/**
 * Derives a realistic seeded carpool offer from an existing group member when
 * the event is a drive-friendly / outdoor outing with active members and no
 * user-saved override exists yet for that member.
 */
function buildSeededOffer(
  event: Event,
  groups: Group[],
  users: User[],
  selfUserId: string | null,
): CarpoolOffer | null {
  const parking = assessVenueParking(event, null);
  const blob = normalize([event.locationArea, event.title, event.category].filter(Boolean).join(' '));
  const isCarFriendlyEvent =
    parking.difficulty === 'easy' ||
    /(?:παρνηθ|parnitha|υμηττ|hymettus|πεντελ|penteli|βουλιαγμεν|vouliagmeni|κπισν|σνφ|snf|πεζοπορ|hiking|παραλι|beach|εκδρομ|trip)/.test(
      blob,
    );
  if (!isCarFriendlyEvent) return null;

  const activeGroups = groups.filter((g) => g.eventId === event.id && g.status !== 'cancelled');
  if (activeGroups.length === 0) return null;

  // Prefer the user's own group if they belong to one, otherwise the first active group
  const preferredGroup =
    (selfUserId ? activeGroups.find((g) => g.members.includes(selfUserId)) : undefined) ??
    activeGroups[0];

  const candidateId = preferredGroup.members.find((id) => id !== selfUserId);
  if (!candidateId) return null;

  const driver = users.find((u) => u.id === candidateId);
  if (!driver) return null;

  // Deterministic pickup area and seat count based on event/driver id
  const hash = [...`${event.id}:${driver.id}`].reduce((acc, ch) => acc + ch.charCodeAt(0), 0);
  const pickupArea = SEED_CARPOOL_AREAS[hash % SEED_CARPOOL_AREAS.length];
  const seatsTotal = 3;

  return {
    driverId: driver.id,
    driverName: driver.name.split(' ')[0] || driver.name,
    driverPhotoUrl: driver.photoUrl,
    seatsTotal,
    riderIds: [],
    pickupArea,
    groupId: preferredGroup.id,
    updatedAt: new Date(0).toISOString(),
    seeded: true,
  };
}

/**
 * Returns the merged list of active carpool offers for an event (explicit
 * persisted offers + any untouched realistic seeded group driver).
 */
export function getEventCarpoolOffers(opts: {
  event: Event;
  groups: Group[];
  users: User[];
  selfUserId: string | null;
}): CarpoolOffer[] {
  const { event, groups, users, selfUserId } = opts;
  const all = readStore();
  const saved = all[event.id];
  const explicitOffers = Array.isArray(saved?.offers) ? saved.offers : [];
  const dismissed = new Set(saved?.dismissedSeedDriverIds ?? []);

  const result: CarpoolOffer[] = [...explicitOffers];
  const seeded = buildSeededOffer(event, groups, users, selfUserId);
  if (
    seeded &&
    !dismissed.has(seeded.driverId) &&
    !result.some((o) => o.driverId === seeded.driverId)
  ) {
    result.push(seeded);
  }

  return result;
}

export function summarizeCarpool(offers: CarpoolOffer[]): {
  driverCount: number;
  totalFreeSeats: number;
  firstDriverName: string | null;
} {
  let totalFreeSeats = 0;
  for (const offer of offers) {
    totalFreeSeats += Math.max(0, offer.seatsTotal - offer.riderIds.length);
  }
  return {
    driverCount: offers.length,
    totalFreeSeats,
    firstDriverName: offers[0]?.driverName ?? null,
  };
}

/** Adds or updates the current user's carpool offer for an event. */
export function upsertMyCarpoolOffer(opts: {
  eventId: string;
  driverId: string;
  driverName: string;
  driverPhotoUrl?: string;
  seatsTotal: number;
  pickupArea?: string;
  groupId?: string;
}): CarpoolOffer[] {
  const { eventId, driverId, driverName, driverPhotoUrl, seatsTotal, pickupArea, groupId } = opts;
  const clampedSeats = Math.max(1, Math.min(4, Math.round(seatsTotal)));
  const all = readStore();
  const prev = all[eventId] ?? { offers: [] };
  const existing = prev.offers.find((o) => o.driverId === driverId);
  const nextOffer: CarpoolOffer = {
    driverId,
    driverName,
    driverPhotoUrl,
    seatsTotal: clampedSeats,
    riderIds: existing ? existing.riderIds.slice(0, clampedSeats) : [],
    pickupArea: pickupArea?.trim() || undefined,
    groupId,
    updatedAt: new Date().toISOString(),
    seeded: false,
  };

  const nextOffers = [
    nextOffer,
    ...prev.offers.filter((o) => o.driverId !== driverId),
  ];

  all[eventId] = { ...prev, offers: nextOffers };
  writeStore(all);
  return nextOffers;
}

/** Removes the current user's carpool offer for an event. */
export function removeMyCarpoolOffer(eventId: string, driverId: string): void {
  const all = readStore();
  const prev = all[eventId] ?? { offers: [] };
  all[eventId] = {
    ...prev,
    offers: prev.offers.filter((o) => o.driverId !== driverId),
    dismissedSeedDriverIds: [...new Set([...(prev.dismissedSeedDriverIds ?? []), driverId])],
  };
  writeStore(all);
}

/** Reserves or releases a passenger seat in a specific driver's carpool offer. */
export function toggleCarpoolSeat(opts: {
  eventId: string;
  offer: CarpoolOffer;
  riderId: string;
}): { reserved: boolean } {
  const { eventId, offer, riderId } = opts;
  if (offer.driverId === riderId) return { reserved: false };

  const all = readStore();
  const prev = all[eventId] ?? { offers: [] };
  const existing = prev.offers.find((o) => o.driverId === offer.driverId) ?? {
    ...offer,
    seeded: false,
  };

  const alreadyIn = existing.riderIds.includes(riderId);
  if (!alreadyIn && existing.riderIds.length >= existing.seatsTotal) {
    return { reserved: false };
  }

  const nextRiderIds = alreadyIn
    ? existing.riderIds.filter((id) => id !== riderId)
    : [...existing.riderIds, riderId];

  const updatedOffer: CarpoolOffer = {
    ...existing,
    riderIds: nextRiderIds,
    updatedAt: new Date().toISOString(),
    seeded: false,
  };

  const nextOffers = [
    ...prev.offers.filter((o) => o.driverId !== offer.driverId),
    updatedOffer,
  ];

  all[eventId] = { ...prev, offers: nextOffers };
  writeStore(all);
  return { reserved: !alreadyIn };
}

/** Formats a clear bilingual group-chat announcement for a driver's carpool offer. */
export function formatCarpoolChatAnnouncement(opts: {
  eventTitle: string;
  locationArea?: string;
  seatsTotal: number;
  pickupArea?: string;
  isGreek: boolean;
}): string {
  const { eventTitle, locationArea, seatsTotal, pickupArea, isGreek } = opts;
  const fromPartEl = pickupArea ? ` από ${pickupArea}` : '';
  const fromPartEn = pickupArea ? ` from ${pickupArea}` : '';
  const seatWordEl = seatsTotal === 1 ? '1 ελεύθερη θέση' : `${seatsTotal} ελεύθερες θέσεις`;
  const seatWordEn = seatsTotal === 1 ? '1 free seat' : `${seatsTotal} free seats`;

  if (isGreek) {
    return `Πάω με αυτοκίνητο για «${eventTitle}» (${locationArea || 'Αθήνα'})${fromPartEl} — έχω ${seatWordEl} για carpool! Ποιος θέλει να έρθει μαζί;`;
  }
  return `I’m driving to “${eventTitle}” (${locationArea || 'Athens'})${fromPartEn} — I have ${seatWordEn} for carpool! Who wants to ride along?`;
}
