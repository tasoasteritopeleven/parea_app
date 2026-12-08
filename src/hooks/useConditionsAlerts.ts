import { useEffect } from 'react';
import { useStore } from '../store';
import { getEventDateRange } from '../lib/eventCalendarExport';
import { isLiveCatalogEvent } from '../lib/eventDisplay';
import type { Event } from '../types';

const SENT_KEY = 'nakamas.conditions-alerted.v1';

function readSent(): Set<string> {
  try {
    return new Set(JSON.parse(localStorage.getItem(SENT_KEY) || '[]') as string[]);
  } catch {
    return new Set();
  }
}

function writeSent(keys: Set<string>) {
  try {
    localStorage.setItem(SENT_KEY, JSON.stringify([...keys].slice(-200)));
  } catch {
    /* the worst case is one repeated alert */
  }
}

/**
 * Puts a weather heads-up in the bell for the person's own plans in the next
 * 48 hours, once per event and date. Checks on start and every hour.
 */
export function useConditionsAlerts() {
  const userId = useStore((s) => s.currentUser?.id ?? null);

  useEffect(() => {
    if (!userId) return;
    let alive = true;
    const run = async () => {
      const { groups, events, addNotification } = useStore.getState();
      const plans = groups
        .filter((g) => g.members.includes(userId) && (g.status === 'pending' || g.status === 'confirmed'))
        .map((g) => events.find((e) => e.id === g.eventId))
        .filter((e): e is Event => Boolean(e && isLiveCatalogEvent(e) && typeof e.lat === 'number' && typeof e.lng === 'number'))
        .filter((e, i, list) => list.findIndex((x) => x.id === e.id) === i)
        .map((event) => ({ event, range: getEventDateRange(event) }))
        .filter((p): p is { event: Event; range: { start: Date; end: Date } } => Boolean(p.range))
        .filter((p) => {
          const ms = p.range.start.getTime() - Date.now();
          return ms > 0 && ms <= 48 * 3_600_000;
        });
      if (plans.length === 0) return;
      // The forecast code loads only when there is a plan in the next 48 hours.
      const [{ plannedAlerts }, { cachedForecast, loadForecast }] = await Promise.all([
        import('../lib/conditions/alerts'),
        import('../lib/conditions/weather'),
      ]);
      if (!alive) return;
      await Promise.all(plans.map((p) => loadForecast(p.event.lat as number, p.event.lng as number)));
      if (!alive) return;
      const sent = readSent();
      const alerts = plannedAlerts(plans, (e) => cachedForecast(e.lat as number, e.lng as number), sent);
      for (const a of alerts) {
        addNotification({
          id: `n_cond_${a.key}`,
          type: 'conditions',
          messageGr: a.el,
          messageEn: a.en,
          timeGr: 'μόλις τώρα',
          timeEn: 'just now',
          read: false,
          eventId: a.eventId,
          forUserId: userId,
        });
        sent.add(a.key);
      }
      if (alerts.length) writeSent(sent);
    };
    void run();
    const id = window.setInterval(() => void run(), 60 * 60 * 1000);
    return () => {
      alive = false;
      window.clearInterval(id);
    };
  }, [userId]);
}
