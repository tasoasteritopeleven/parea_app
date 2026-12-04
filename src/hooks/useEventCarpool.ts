import { useEffect, useMemo, useState } from 'react';
import {
  CARPOOL_UPDATED_EVENT,
  getEventCarpoolOffers,
  summarizeCarpool,
  type CarpoolOffer,
} from '../lib/conditions/carpool';
import type { Event, Group, User } from '../types';

/**
 * Live-synced hook returning active group carpool offers and free seat summary
 * for an event. Automatically updates across Summary, Extended, and Compare views.
 */
export function useEventCarpool(opts: {
  event: Event;
  groups: Group[];
  users: User[];
  selfUserId: string | null;
}): {
  offers: CarpoolOffer[];
  driverCount: number;
  totalFreeSeats: number;
  firstDriverName: string | null;
} {
  const { event, groups, users, selfUserId } = opts;
  const [version, setVersion] = useState(0);

  useEffect(() => {
    const bump = () => setVersion((v) => v + 1);
    window.addEventListener(CARPOOL_UPDATED_EVENT, bump);
    window.addEventListener('storage', bump);
    return () => {
      window.removeEventListener(CARPOOL_UPDATED_EVENT, bump);
      window.removeEventListener('storage', bump);
    };
  }, []);

  const offers = useMemo(
    () => getEventCarpoolOffers({ event, groups, users, selfUserId }),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [event, groups, users, selfUserId, version],
  );

  const summary = useMemo(() => summarizeCarpool(offers), [offers]);

  return { offers, ...summary };
}
