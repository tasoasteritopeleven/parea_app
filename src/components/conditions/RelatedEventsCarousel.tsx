import { useMemo, useRef } from 'react';
import { Link } from 'react-router-dom';
import { ChevronLeft, ChevronRight } from 'lucide-react';
import { useStore } from '../../store';
import { useLanguage } from '../../lib/i18n';
import { formatPlanWhen } from '../../lib/dateLocale';
import { formatLocationArea, isLiveCatalogEvent } from '../../lib/eventDisplay';
import { getEventDateRange } from '../../lib/eventCalendarExport';
import { relatedForEvent, type RelatedMode } from '../../lib/conditions/related';
import { buildAdvice } from '../../lib/conditions/advice';
import { eventSetting } from '../../lib/conditions/setting';
import { worstHourBetween } from '../../lib/conditions/weather';
import { useForecast } from '../../hooks/useConditions';
import { EventCoverImg } from '../common/EventCoverImg';
import type { Event } from '../../types';

function Rail({ id, title, items }: { id: string; title: string; items: Event[] }) {
  const { t, language } = useLanguage();
  const rail = useRef<HTMLOListElement>(null);
  const scroll = (dir: 1 | -1) => rail.current?.scrollBy({ left: dir * rail.current.clientWidth * 0.8, behavior: 'smooth' });
  return (
    <section aria-labelledby={id} className="mt-6 md:mt-8" data-related-events={id}>
      <div className="mb-3 flex items-center justify-between gap-2">
        <h2 id={id} className="text-sm font-bold text-ink">
          {title}
        </h2>
        {items.length > 2 && (
          <div className="hidden gap-1 md:flex">
            <button type="button" onClick={() => scroll(-1)} aria-label={t('Προηγούμενες', 'Previous')} className="flex h-8 w-8 items-center justify-center rounded-full border border-border text-ink hover:bg-surface">
              <ChevronLeft className="h-4 w-4" aria-hidden />
            </button>
            <button type="button" onClick={() => scroll(1)} aria-label={t('Επόμενες', 'Next')} className="flex h-8 w-8 items-center justify-center rounded-full border border-border text-ink hover:bg-surface">
              <ChevronRight className="h-4 w-4" aria-hidden />
            </button>
          </div>
        )}
      </div>
      <ol ref={rail} className="-mx-1 flex snap-x snap-mandatory gap-3 overflow-x-auto px-1 pb-2">
        {items.map((e) => (
          <li key={e.id} className="w-56 shrink-0 snap-start">
            <Link
              to={`/events/${e.id}`}
              className="block overflow-hidden rounded-2xl border border-border bg-surface-raised shadow-soft focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent"
            >
              <EventCoverImg event={e} loading="lazy" className="h-28 w-full object-cover" />
              <span className="block p-3">
                <span className="block text-xs font-bold text-accent-strong">{formatPlanWhen(e.date, e.time, language)}</span>
                <span className="mt-0.5 line-clamp-2 block text-sm font-bold text-ink">{e.title}</span>
                <span className="mt-0.5 block truncate text-xs font-medium text-ink-muted">{formatLocationArea(e.locationArea, language)}</span>
              </span>
            </Link>
          </li>
        ))}
      </ol>
    </section>
  );
}

/**
 * The foot of the event page. Normally: other events on the days and hours you
 * said you are free, never competing with this one. When this one is cancelled
 * or likely rained off: first what else is on at the same day and time, then
 * the rest.
 */
export function RelatedEventsCarousel({ event }: { event: Event }) {
  const { t } = useLanguage();
  const events = useStore((s) => s.events);
  const groups = useStore((s) => s.groups);
  const me = useStore((s) => s.currentUser);
  const userSettings = useStore((s) => s.userSettings);
  const { forecast } = useForecast(event.lat, event.lng);
  const range = getEventDateRange(event);
  const hour = range ? worstHourBetween(forecast, range.start, range.end) : null;
  const rainy = Boolean(
    range && hour && eventSetting(event) === 'outdoor' && buildAdvice({ setting: 'outdoor', hour, start: range.start, end: range.end }).weatherRisk,
  );
  const mode: RelatedMode = !isLiveCatalogEvent(event) ? 'cancelled' : rainy ? 'at_risk' : 'normal';
  const freeTime = useMemo(
    () => [...(userSettings.availability ?? []), ...(me?.discoveryPrefs?.schedule ?? [])],
    [userSettings.availability, me],
  );

  const result = useMemo(() => {
    const busy = me
      ? groups
          .filter((g) => g.members.includes(me.id) && (g.status === 'pending' || g.status === 'confirmed') && g.eventId !== event.id)
          .map((g) => events.find((e) => e.id === g.eventId))
          .map((e) => (e ? getEventDateRange(e) : null))
          .filter((r): r is { start: Date; end: Date } => Boolean(r))
      : [];
    return relatedForEvent(event, events, { busy, freeTime, mode });
  }, [event, events, groups, me, freeTime, mode]);

  const sameTitle =
    mode === 'at_risk'
      ? t('Αν βρέξει: την ίδια ώρα, σε κλειστό χώρο', 'If it rains: same time, indoors')
      : t('Την ίδια μέρα και ώρα, αντί γι’ αυτή', 'Same day and time, instead of this one');
  const otherTitle =
    freeTime.length > 0
      ? t('Τις ώρες που είσαι ελεύθερος', 'When you are free')
      : t('Μπορεί να σου αρέσουν, άλλες μέρες', 'You may also like, on other days');

  return (
    <>
      {result.sameTime.length > 0 && <Rail id="related-same-time" title={sameTitle} items={result.sameTime} />}
      {result.other.length >= 2 && <Rail id="related-other" title={otherTitle} items={result.other} />}
    </>
  );
}
