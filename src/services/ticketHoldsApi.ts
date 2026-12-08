/**
 * Seat holds the venue confirms through a link (Φ29). Fails soft (null) on
 * static hosting; the app then keeps the demo hold, and says so.
 */
import { identityHeaders, jsonInit, softCall } from './softApi';

export interface HoldCardDto {
  eventTitle: string;
  date: string;
  time: string;
  area: string;
  seats: number;
  unitPrice: number;
  hostFirstName: string;
}

export type HoldStatus = 'pending' | 'confirmed' | 'declined' | 'cancelled';

export interface HoldViewDto {
  id: string;
  card: HoldCardDto;
  status: HoldStatus;
  note: string;
  decidedAt: string | null;
}

const asView = (body: unknown): HoldViewDto | null => {
  const b = body as Partial<HoldViewDto> | null;
  return b && typeof b.id === 'string' && b.card && typeof b.status === 'string' ? (b as HoldViewDto) : null;
};

export type CreateHoldResult =
  | { ok: true; id: string; venueKey: string }
  | { ok: false; reason: 'offline' | 'denied' | 'error' }
  | { ok: false; reason: 'conflict'; seats: number; members: string[] };

export function parseRosterConflict(status: number, body: unknown): { seats: number; members: string[] } | null {
  if (status !== 409) return null;
  const b = body as { error?: unknown; seats?: unknown; members?: unknown } | null;
  if (b?.error !== 'Roster mismatch') return null;
  const members = Array.isArray(b.members) ? b.members.filter((id): id is string => typeof id === 'string' && id.length > 0) : [];
  const seats = typeof b.seats === 'number' && Number.isInteger(b.seats) && b.seats > 0 ? b.seats : members.length;
  if (!members.length && seats < 1) return null;
  return { seats: members.length || seats, members };
}

export async function createVenueHold(
  card: HoldCardDto,
  hostKey: string,
  group: { groupId: string; me: string },
): Promise<CreateHoldResult> {
  const res = await softCall('/api/ticket-holds', {
    method: 'POST',
    ...jsonInit({ card, hostKey, groupId: group.groupId }, await identityHeaders(group.me)),
  });
  if (!res) return { ok: false, reason: 'offline' };
  const b = res.body as { id?: unknown; venueKey?: unknown } | null | undefined;
  if (res.status === 201 && typeof b?.id === 'string' && typeof b.venueKey === 'string') return { ok: true, id: b.id, venueKey: b.venueKey };
  if (res.status === 401 || res.status === 403) return { ok: false, reason: 'denied' };
  const conflict = parseRosterConflict(res.status, res.body);
  if (conflict) return { ok: false, reason: 'conflict', ...conflict };
  return { ok: false, reason: 'error' };
}

export interface MemberHoldViewDto {
  id: string;
  groupId: string;
  status: HoldStatus;
  note: string;
  decidedAt: string | null;
  payments: Record<string, 'pending' | 'paid'>;
  unitPrice: number;
  seats: number;
}

const asMemberView = (body: unknown): MemberHoldViewDto | null => {
  const b = body as Partial<MemberHoldViewDto> & { hostKey?: unknown; venueKey?: unknown } | null;
  if (!b || typeof b.id !== 'string' || typeof b.groupId !== 'string' || typeof b.status !== 'string') return null;
  if (b.hostKey || b.venueKey) return null;
  if (!b.payments || typeof b.payments !== 'object') return null;
  return b as MemberHoldViewDto;
};

export async function readHoldAsMember(groupId: string, me: string): Promise<MemberHoldViewDto | null> {
  const res = await softCall(`/api/ticket-holds/group/${encodeURIComponent(groupId)}`, { headers: await identityHeaders(me) });
  return res?.status === 200 ? asMemberView(res.body) : null;
}

export async function payHoldShare(
  groupId: string,
  me: string,
  holdId: string,
): Promise<MemberHoldViewDto | 'unavailable' | 'mismatch' | 'error'> {
  const res = await softCall(`/api/ticket-holds/group/${encodeURIComponent(groupId)}/pay`, {
    method: 'POST',
    ...jsonInit({ holdId }, await identityHeaders(me)),
  });
  if (!res) return 'unavailable';
  if (res.status === 409 && (res.body as { error?: unknown } | null)?.error === 'Hold mismatch') return 'mismatch';
  return (res.status === 200 && asMemberView(res.body)) || 'error';
}

export async function linkHoldToGroup(id: string, hostKey: string, groupId: string, me: string): Promise<MemberHoldViewDto | 'unavailable' | 'error'> {
  const res = await softCall(`/api/ticket-holds/${encodeURIComponent(id)}/link`, {
    method: 'POST',
    ...jsonInit({ groupId }, { ...(await identityHeaders(me)), 'X-Host-Key': hostKey }),
  });
  if (!res) return 'unavailable';
  return (res.status === 200 && asMemberView(res.body)) || 'error';
}

export async function payHoldByHostKey(id: string, hostKey: string, me: string): Promise<boolean | 'unavailable'> {
  const res = await softCall(`/api/ticket-holds/${encodeURIComponent(id)}/pay`, {
    method: 'POST',
    ...jsonInit({}, { ...(await identityHeaders(me)), 'X-Host-Key': hostKey }),
  });
  if (!res) return 'unavailable';
  return res.status === 200;
}

export async function readHoldAsHost(id: string, hostKey: string): Promise<HoldViewDto | null> {
  const res = await softCall(`/api/ticket-holds/${encodeURIComponent(id)}`, { headers: { 'X-Host-Key': hostKey } });
  return res?.status === 200 ? asView(res.body) : null;
}

export type VenueRead = HoldViewDto | 'forbidden' | 'not_found' | 'unavailable';

export async function readHoldAsVenue(id: string, venueKey: string): Promise<VenueRead> {
  const res = await softCall(`/api/ticket-holds/${encodeURIComponent(id)}`, { headers: { 'X-Venue-Key': venueKey } });
  if (!res) return 'unavailable';
  if (res.status === 403) return 'forbidden';
  if (res.status === 404) return 'not_found';
  return asView(res.body) ?? 'unavailable';
}

export async function decideAsVenue(
  id: string,
  venueKey: string,
  decision: 'confirmed' | 'declined',
  note: string,
): Promise<HoldViewDto | 'already_decided' | 'error'> {
  const res = await softCall(`/api/ticket-holds/${encodeURIComponent(id)}/decision`, {
    method: 'POST',
    ...jsonInit({ decision, note }, { 'X-Venue-Key': venueKey }),
  });
  if (res?.status === 409) return 'already_decided';
  return (res?.status === 200 && asView(res.body)) || 'error';
}

export async function cancelVenueHold(id: string, hostKey: string): Promise<boolean | null> {
  const res = await softCall(`/api/ticket-holds/${encodeURIComponent(id)}/cancel`, { method: 'POST', headers: { 'X-Host-Key': hostKey } });
  if (!res) return null;
  return res.status === 200;
}

export async function cancelGroupHold(
  groupId: string,
  me: string,
  holdId: string,
): Promise<'ok' | 'unavailable' | 'mismatch' | 'error'> {
  const res = await softCall(`/api/ticket-holds/group/${encodeURIComponent(groupId)}/cancel`, {
    method: 'POST',
    ...jsonInit({ holdId }, await identityHeaders(me)),
  });
  if (!res) return 'unavailable';
  if (res.status === 409 && (res.body as { error?: unknown } | null)?.error === 'Hold mismatch') return 'mismatch';
  return res.status === 200 ? 'ok' : 'error';
}
