import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { CloudSun } from 'lucide-react';
import { Modal } from '../common/Modal';
import { useCoverTone } from '../../hooks/useCoverTone';
import { useConditionsCoverTheme } from '../../hooks/useConditionsCoverTheme';
import { useDiscoverCardImageDepth } from '../../hooks/useDiscoverCardImageDepth';
import { useLanguage } from '../../lib/i18n';
import { cn } from '../../lib/utils';
import { getEventDateRange } from '../../lib/eventCalendarExport';
import { isLiveCatalogEvent } from '../../lib/eventDisplay';
import { eventSetting } from '../../lib/conditions/setting';
import { forecastAt, weatherKind, WEATHER_LABEL } from '../../lib/conditions/weather';
import { useForecast } from '../../hooks/useConditions';
import type { Event } from '../../types';
import { ConditionsPhotoBackdrop } from './ConditionsPhotoBackdrop';
import { EventConditionsDeck } from './EventConditionsDeck';
import { WeatherIcon } from './WeatherIcon';

/**
 * Small «☀ 18°» on a plan card: the forecast for that evening at a glance. A tap
 * opens «Πριν πας» (weather, trip, who is going) without leaving the list.
 */
export function EventConditionsChip({
  event,
  className,
  tone = 'surface',
  withinDays,
  requireForecast = false,
  labelled = false,
  inPage = false,
}: {
  event: Event;
  className?: string;
  tone?: 'surface' | 'photo';
  /** Only fetch for events this close (the forecast reaches 16 days). */
  withinDays?: number;
  /** Feeds: show nothing rather than an empty icon when there is no forecast yet. */
  requireForecast?: boolean;
  /** Show the words «Πριν πας» beside the forecast (event page chip row). */
  labelled?: boolean;
  /** On the event page itself: the popup offers «Δες το στη σελίδα» instead of opening the event. */
  inPage?: boolean;
}) {
  const { t } = useLanguage();
  const [open, setOpen] = useState(false);
  const setting = eventSetting(event);
  const start = getEventDateRange(event)?.start ?? null;
  const soon = withinDays === undefined || (start !== null && start.getTime() > Date.now() && start.getTime() - Date.now() < withinDays * 86_400_000);
  // Far-off events in a feed do not fetch at all.
  const { forecast } = useForecast(soon ? event.lat : undefined, soon ? event.lng : undefined);
  if (setting === 'online' || typeof event.lat !== 'number') return null;
  const hour = start ? forecastAt(forecast, start) : null;
  const kind = hour ? weatherKind(hour.code) : null;
  if (requireForecast && !hour) return null;
  const label = hour && kind
    ? t(`Πριν πας: ${hour.tempC}°, ${WEATHER_LABEL[kind].el.toLowerCase()}, βροχή ${hour.rainChance}%`, `Before you go: ${hour.tempC}°, ${WEATHER_LABEL[kind].en.toLowerCase()}, rain ${hour.rainChance}%`)
    : t('Πριν πας: καιρός, διαδρομή, ποιοι πάνε', 'Before you go: weather, trip, who is going');

  return (
    <>
      <button
        type="button"
        onClick={(e) => {
          e.preventDefault();
          e.stopPropagation();
          setOpen(true);
        }}
        aria-label={label}
        title={label}
        data-conditions-chip=""
        className={cn(
          'tap-area inline-flex min-h-7 shrink-0 items-center gap-1 rounded-full px-2 text-xs font-bold tabular-nums',
          tone === 'photo' ? 'bg-black/45 text-white backdrop-blur-sm' : 'border border-border bg-surface-raised text-ink',
          className,
        )}
      >
        {hour && kind ? (
          <>
            <WeatherIcon kind={kind} isDay={hour.isDay} className={cn('h-3.5 w-3.5', tone === 'photo' && 'text-white')} />
            {hour.tempC}°
            {hour.rainChance >= 30 && <span className="font-medium opacity-90">· {hour.rainChance}%</span>}
          </>
        ) : (
          <CloudSun className="h-3.5 w-3.5" aria-hidden />
        )}
        {labelled && <span className="ml-0.5">{t('Πριν πας', 'Before you go')}</span>}
      </button>
      <EventConditionsPeek event={event} open={open} onClose={() => setOpen(false)} inPage={inPage} />
    </>
  );
}

/** Same sheet the event-card weather chip opens — details, conditions, traffic. */
export function EventConditionsPeek({
  event,
  open,
  onClose,
  inPage = false,
}: {
  event: Event;
  open: boolean;
  onClose: () => void;
  inPage?: boolean;
}) {
  const { t } = useLanguage();
  const navigate = useNavigate();
  const coverTone = useCoverTone(event);
  const { isPhotoBand } = useConditionsCoverTheme();
  const { depth } = useDiscoverCardImageDepth();
  const isCancelled = !isLiveCatalogEvent(event);
  const openEvent = () => {
    onClose();
    if (inPage) {
      window.setTimeout(() => document.getElementById('conditions')?.scrollIntoView({ behavior: 'smooth', block: 'start' }), 60);
    } else {
      navigate(`/events/${event.id}#conditions`);
    }
  };
  const footer = (
    <button
      type="button"
      onClick={openEvent}
      data-conditions-open-event=""
      className={cn(
        'inline-flex min-h-9 w-full items-center justify-center rounded-full border text-xs font-bold',
        isPhotoBand
          ? 'border-white/30 bg-surface-raised/90 text-ink shadow-soft backdrop-blur-md hover:bg-surface-raised'
          : 'border-border text-ink hover:bg-surface',
      )}
    >
      {inPage ? t('Δες το στη σελίδα', 'See it on the page') : t('Άνοιγμα εκδήλωσης', 'Open event')}
    </button>
  );

  if (isPhotoBand) {
    return (
      <Modal
        open={open}
        onClose={onClose}
        title={t('Πριν πας', 'Before you go')}
        size="lg"
        backdrop={
          <ConditionsPhotoBackdrop
            event={event}
            depth={depth}
            grayscale={isCancelled}
            presentation="photo-band"
          />
        }
        headerOnPhoto
      >
        <EventConditionsDeck
          event={event}
          compact
          bare
          headerLeft={<p className="text-sm font-bold">{event.title}</p>}
          footer={footer}
        />
      </Modal>
    );
  }

  return (
    <Modal
      open={open}
      onClose={onClose}
      title={t('Πριν πας', 'Before you go')}
      size="lg"
      flush
      coverTone={coverTone}
    >
      <EventConditionsDeck
        event={event}
        compact
        imageDepth="full"
        overlayChrome
        className="rounded-none border-0 shadow-none"
        headerLeft={<p className="text-sm font-bold">{event.title}</p>}
        footer={footer}
      />
    </Modal>
  );
}
