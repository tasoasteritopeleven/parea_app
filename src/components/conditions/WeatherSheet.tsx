import { useEffect, useId, useMemo, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { ArrowLeft, Calendar, LocateFixed, MapPin, Search, X } from 'lucide-react';
import { Modal } from '../common/Modal';
import { EventCoverImg } from '../common/EventCoverImg';
import { useStore } from '../../store';
import { useLanguage } from '../../lib/i18n';
import { cn } from '../../lib/utils';
import { formatPlanWhen, formatPlanWhenDay } from '../../lib/dateLocale';
import { getEventDateRange } from '../../lib/eventCalendarExport';
import { isLiveCatalogEvent } from '../../lib/eventDisplay';
import { parseDurationHours } from '../../lib/miniOutings';
import { buildAdvice } from '../../lib/conditions/advice';
import { eventSetting } from '../../lib/conditions/setting';
import { hourKey, weatherKind, WEATHER_LABEL, worstHourBetween, type Forecast } from '../../lib/conditions/weather';
import { useForecast, useMyLocation } from '../../hooks/useConditions';
import { useDiscoverCardImageDepth } from '../../hooks/useDiscoverCardImageDepth';
import type { Event } from '../../types';
import { useCoverTone } from '../../hooks/useCoverTone';
import { useConditionsCoverTheme } from '../../hooks/useConditionsCoverTheme';
import { ConditionsPhotoBackdrop } from './ConditionsPhotoBackdrop';
import { EventConditionsDeck } from './EventConditionsDeck';
import { WeatherIcon } from './WeatherIcon';

const LEVEL_DOT = { good: 'bg-emerald-500', watch: 'bg-amber-500', risk: 'bg-rose-500' } as const;

const normalizeForSearch = (value: string): string =>
  value
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .trim();

function PlanWeatherRow({ event, onOpen }: { event: Event; onOpen: () => void }) {
  const { t, language } = useLanguage();
  const { forecast } = useForecast(event.lat, event.lng);
  const range = getEventDateRange(event);
  const start = range?.start ?? null;
  const end = range?.end ?? (start ? new Date(start.getTime() + parseDurationHours(event.duration) * 3_600_000) : null);
  const hour = start && end ? worstHourBetween(forecast, start, end) : null;
  const kind = hour ? weatherKind(hour.code) : null;
  const advice = start ? buildAdvice({ setting: eventSetting(event), hour, start }) : null;
  return (
    <li>
      <button type="button" onClick={onOpen} className="flex w-full items-center gap-3 rounded-xl px-2 py-2 text-left hover:bg-surface">
        <span className={cn('h-2.5 w-2.5 shrink-0 rounded-full', advice ? LEVEL_DOT[advice.level] : 'bg-border')} aria-hidden />
        <span className="min-w-0 flex-1">
          <span className="block truncate text-sm font-bold text-ink">{event.title}</span>
          <span className="block text-xs font-medium text-ink-muted">{formatPlanWhen(event.date, event.time, language)}</span>
        </span>
        {hour && kind ? (
          <span className="flex shrink-0 items-center gap-1 text-xs font-bold tabular-nums text-ink">
            <WeatherIcon kind={kind} isDay={hour.isDay} className="h-4 w-4" />
            {hour.tempC}°{hour.rainChance >= 30 ? ` · ${hour.rainChance}%` : ''}
          </span>
        ) : (
          <span className="shrink-0 text-xs font-medium text-ink-muted">{t('χωρίς πρόγνωση ακόμη', 'no forecast yet')}</span>
        )}
      </button>
    </li>
  );
}

function Now({ forecast }: { forecast: Forecast }) {
  const { t } = useLanguage();
  const now = forecast.current;
  if (!now) return null;
  const kind = weatherKind(now.code);
  return (
    <div className="flex items-center gap-4">
      <WeatherIcon kind={kind} isDay={now.isDay} className="h-10 w-10" />
      <div>
        <p className="text-3xl font-extrabold tabular-nums text-ink">{now.tempC}°</p>
        <p className="text-sm font-bold text-ink">{t(WEATHER_LABEL[kind].el, WEATHER_LABEL[kind].en)}</p>
        <p className="text-xs font-medium text-ink-muted">
          {t('Αίσθηση', 'Feels like')} {now.feelsC}° · {t('αέρας', 'wind')} {now.windKmh} km/h
        </p>
      </div>
    </div>
  );
}

/**
 * Global header Weather sheet:
 * - Instant event autocomplete search bar at the top to inspect any event's
 *   swipeable «Πριν πας» conditions deck directly (with full-bleed event cover photo).
 * - City / near-you weather overview (now, next hours, next days, your upcoming plans).
 */
export function WeatherSheet({ open, onClose }: { open: boolean; onClose: () => void }) {
  const { t, language } = useLanguage();
  const navigate = useNavigate();
  const location = useMyLocation();
  const { depth } = useDiscoverCardImageDepth();
  const { isPhotoBand } = useConditionsCoverTheme();
  const place = location.position ?? { lat: 37.9838, lng: 23.7275 };
  const { forecast, status } = useForecast(place.lat, place.lng);
  const me = useStore((s) => s.currentUser);
  const groups = useStore((s) => s.groups);
  const events = useStore((s) => s.events);

  const [query, setQuery] = useState('');
  const [dropdownOpen, setDropdownOpen] = useState(false);
  const [highlightedIdx, setHighlightedIdx] = useState(0);
  const [selectedEventId, setSelectedEventId] = useState<string | null>(null);
  const listboxId = useId();
  const searchBoxRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) {
      setQuery('');
      setDropdownOpen(false);
      setHighlightedIdx(0);
      setSelectedEventId(null);
    }
  }, [open]);

  useEffect(() => {
    const onPointerDown = (e: MouseEvent) => {
      if (searchBoxRef.current && !searchBoxRef.current.contains(e.target as Node)) {
        setDropdownOpen(false);
      }
    };
    document.addEventListener('mousedown', onPointerDown);
    return () => document.removeEventListener('mousedown', onPointerDown);
  }, []);

  const searchableEvents = useMemo(() => {
    const now = Date.now();
    return events
      .filter((e) => eventSetting(e) !== 'online')
      .sort((a, b) => {
        const aLive = isLiveCatalogEvent(a) ? 0 : 1;
        const bLive = isLiveCatalogEvent(b) ? 0 : 1;
        if (aLive !== bLive) return aLive - bLive;
        const at = getEventDateRange(a)?.start.getTime() ?? Number.MAX_SAFE_INTEGER;
        const bt = getEventDateRange(b)?.start.getTime() ?? Number.MAX_SAFE_INTEGER;
        const aUpcoming = at >= now ? 0 : 1;
        const bUpcoming = bt >= now ? 0 : 1;
        if (aUpcoming !== bUpcoming) return aUpcoming - bUpcoming;
        return at - bt;
      });
  }, [events]);

  const suggestions = useMemo(() => {
    const q = normalizeForSearch(query);
    if (!q) return searchableEvents.slice(0, 6);
    const terms = q.split(/\s+/).filter(Boolean);
    return searchableEvents
      .filter((e) => {
        const haystack = normalizeForSearch(
          [e.title, e.locationArea, e.exactLocation, e.category, ...(e.tags ?? [])].filter(Boolean).join(' '),
        );
        return terms.every((term) => haystack.includes(term));
      })
      .slice(0, 8);
  }, [query, searchableEvents]);

  const selectedEvent = useMemo(
    () => (selectedEventId ? events.find((e) => e.id === selectedEventId) ?? null : null),
    [events, selectedEventId],
  );

  const selectEvent = (ev: Event) => {
    setSelectedEventId(ev.id);
    setQuery(ev.title);
    setDropdownOpen(false);
    setHighlightedIdx(0);
  };

  const clearSelection = () => {
    setSelectedEventId(null);
    setQuery('');
    setDropdownOpen(false);
    setHighlightedIdx(0);
  };

  const onSearchKeyDown: React.KeyboardEventHandler<HTMLInputElement> = (e) => {
    if (!dropdownOpen && (e.key === 'ArrowDown' || e.key === 'ArrowUp')) {
      setDropdownOpen(true);
      return;
    }
    if (e.key === 'ArrowDown') {
      e.preventDefault();
      setHighlightedIdx((prev) => (suggestions.length ? (prev + 1) % suggestions.length : 0));
    } else if (e.key === 'ArrowUp') {
      e.preventDefault();
      setHighlightedIdx((prev) => (suggestions.length ? (prev - 1 + suggestions.length) % suggestions.length : 0));
    } else if (e.key === 'Enter' && dropdownOpen && suggestions[highlightedIdx]) {
      e.preventDefault();
      selectEvent(suggestions[highlightedIdx]);
    } else if (e.key === 'Escape' && dropdownOpen) {
      e.preventDefault();
      e.stopPropagation();
      setDropdownOpen(false);
    }
  };

  const nowKey = hourKey(new Date());
  const nextHours = forecast ? forecast.hours.filter((h) => h.time >= nowKey).filter((_, i) => i % 2 === 0).slice(0, 8) : [];
  const nextDays = forecast ? forecast.days.slice(0, 5) : [];
  const weekAhead = Date.now() + 7 * 86_400_000;
  const myPlans = me
    ? groups
        .filter((g) => g.members.includes(me.id) && (g.status === 'pending' || g.status === 'confirmed'))
        .map((g) => events.find((e) => e.id === g.eventId))
        .filter((e): e is Event => Boolean(e && isLiveCatalogEvent(e) && eventSetting(e) !== 'online'))
        .filter((e) => {
          const s = getEventDateRange(e)?.start.getTime() ?? 0;
          return s > Date.now() && s < weekAhead;
        })
        .sort((a, b) => (getEventDateRange(a)?.start.getTime() ?? 0) - (getEventDateRange(b)?.start.getTime() ?? 0))
        .filter((e, i, list) => list.findIndex((x) => x.id === e.id) === i)
        .slice(0, 3)
    : [];

  const hasPhotoBackdrop = Boolean(selectedEvent);
  const isFullBackdrop = hasPhotoBackdrop && depth === 'full';
  const coverTone = useCoverTone(selectedEvent);
  const sampledPhoto = hasPhotoBackdrop && !isPhotoBand;

  return (
    <Modal
      open={open}
      onClose={onClose}
      title={selectedEvent ? t('Πριν πας', 'Before you go') : t('Καιρός', 'Weather')}
      size={selectedEvent ? 'lg' : 'md'}
      className={selectedEvent ? 'sm:max-w-xl' : undefined}
      flush={sampledPhoto}
      coverTone={sampledPhoto ? coverTone : undefined}
      backdrop={
        selectedEvent && isPhotoBand ? (
          <ConditionsPhotoBackdrop
            event={selectedEvent}
            depth={depth}
            grayscale={!isLiveCatalogEvent(selectedEvent)}
            presentation="photo-band"
          />
        ) : undefined
      }
      headerOnPhoto={hasPhotoBackdrop && isPhotoBand}
    >
      <div className="space-y-4" data-weather-sheet="">
        {/* Direct event search bar with live autocomplete */}
        <div ref={searchBoxRef} className="relative z-20">
          <div
            className={cn(
              'flex items-center gap-2 rounded-xl border px-3 py-1.5 transition-colors focus-within:border-accent',
              hasPhotoBackdrop
                ? 'border-white/30 bg-surface-raised/90 shadow-soft backdrop-blur-md'
                : 'border-border bg-surface',
            )}
          >
            <Search className="h-4 w-4 shrink-0 text-ink-muted" aria-hidden />
            <input
              type="text"
              role="combobox"
              aria-expanded={dropdownOpen}
              aria-controls={listboxId}
              aria-autocomplete="list"
              aria-label={t('Αναζήτηση εκδήλωσης για συνθήκες', 'Search an event for conditions')}
              value={query}
              onFocus={() => setDropdownOpen(true)}
              onChange={(e) => {
                setQuery(e.target.value);
                setDropdownOpen(true);
                setHighlightedIdx(0);
              }}
              onKeyDown={onSearchKeyDown}
              placeholder={t('Βρες εκδήλωση (π.χ. Yoga, Jazz, Πάρνηθα)…', 'Find an event (e.g. Yoga, Jazz, Hike)…')}
              className="min-h-8 w-full bg-transparent text-xs font-medium text-ink placeholder:text-ink-muted focus:outline-none"
            />
            {(query || selectedEvent) && (
              <button
                type="button"
                onClick={clearSelection}
                aria-label={t('Καθαρισμός αναζήτησης', 'Clear search')}
                className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full text-ink-muted hover:bg-surface-raised hover:text-ink"
              >
                <X className="h-3.5 w-3.5" aria-hidden />
              </button>
            )}
          </div>

          {dropdownOpen && (
            <div
              id={listboxId}
              role="listbox"
              aria-label={t('Προτεινόμενες εκδηλώσεις', 'Suggested events')}
              className="absolute inset-x-0 top-full z-30 mt-1.5 max-h-64 overflow-y-auto rounded-2xl border border-border bg-surface-raised p-1.5 shadow-soft-lg"
            >
              {suggestions.length > 0 ? (
                suggestions.map((ev, idx) => {
                  const active = idx === highlightedIdx;
                  const cancelled = !isLiveCatalogEvent(ev);
                  return (
                    <button
                      key={ev.id}
                      type="button"
                      role="option"
                      aria-selected={selectedEventId === ev.id}
                      onMouseEnter={() => setHighlightedIdx(idx)}
                      onClick={() => selectEvent(ev)}
                      className={cn(
                        'flex w-full items-center gap-2.5 rounded-xl px-2 py-2 text-left transition-colors',
                        active ? 'bg-accent-soft/60 text-ink' : 'hover:bg-surface text-ink',
                      )}
                    >
                      <div className="h-9 w-11 shrink-0 overflow-hidden rounded-lg border border-border/60 bg-surface">
                        <EventCoverImg
                          event={ev}
                          alt=""
                          className={cn('h-full w-full object-cover', cancelled && 'grayscale')}
                        />
                      </div>
                      <div className="min-w-0 flex-1">
                        <p className="truncate text-xs font-bold text-ink">{ev.title}</p>
                        <p className="mt-0.5 flex items-center gap-2 truncate text-2xs font-medium text-ink-muted">
                          <span className="inline-flex items-center gap-1">
                            <Calendar className="h-3 w-3 shrink-0" aria-hidden />
                            {formatPlanWhen(ev.date, ev.time, language)}
                          </span>
                          {ev.locationArea && (
                            <span className="inline-flex items-center gap-0.5 truncate">
                              <MapPin className="h-3 w-3 shrink-0" aria-hidden />
                              {ev.locationArea}
                            </span>
                          )}
                        </p>
                      </div>
                    </button>
                  );
                })
              ) : (
                <p className="px-3 py-3 text-center text-xs font-medium text-ink-muted">
                  {t('Δεν βρέθηκε αντίστοιχη εκδήλωση.', 'No matching event found.')}
                </p>
              )}
            </div>
          )}
        </div>

        {/* Selected event inline conditions deck over full-bleed event cover photo */}
        {selectedEvent ? (
          <div className="space-y-3">
            <div className="flex items-center justify-between gap-2">
              <button
                type="button"
                onClick={clearSelection}
                className="tap-area inline-flex min-h-7 items-center gap-1.5 rounded-full border border-white/25 bg-black/35 px-2.5 text-2xs font-semibold text-white backdrop-blur-md transition-colors hover:bg-black/55"
              >
                <ArrowLeft className="h-3 w-3" aria-hidden />
                {t('Καιρός πόλης', 'City weather')}
              </button>
              <span className="truncate text-2xs font-semibold text-white/95 drop-shadow-[0_1px_2px_rgba(0,0,0,0.75)]">
                {formatPlanWhen(selectedEvent.date, selectedEvent.time, language)}
              </span>
            </div>

            <EventConditionsDeck
              key={selectedEvent.id}
              event={selectedEvent}
              compact
              bare={isPhotoBand}
              overlayChrome={sampledPhoto}
              imageDepth={sampledPhoto ? 'full' : depth}
              className={sampledPhoto ? 'rounded-none border-0 shadow-none' : undefined}
              headerLeft={<p className="truncate text-sm font-bold text-white">{selectedEvent.title}</p>}
              footer={
                <button
                  type="button"
                  onClick={() => {
                    onClose();
                    navigate(`/events/${selectedEvent.id}#conditions`);
                  }}
                  className={cn(
                    'tap-area inline-flex min-h-9 w-full items-center justify-center rounded-full border text-xs font-bold transition-colors',
                    isFullBackdrop
                      ? 'border-white/30 bg-surface-raised/90 text-ink shadow-soft backdrop-blur-md hover:bg-surface-raised'
                      : 'border-border bg-surface-raised text-ink hover:bg-surface',
                  )}
                >
                  {t('Άνοιγμα εκδήλωσης', 'Open event')}
                </button>
              }
            />
          </div>
        ) : (
          <div className="space-y-5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <p className="text-xs font-bold text-ink-muted">
                {location.status === 'on' ? t('Κοντά σου', 'Near you') : t('Αθήνα', 'Athens')}
              </p>
              {location.status !== 'on' && location.status !== 'unsupported' && (
                <button
                  type="button"
                  onClick={location.enable}
                  disabled={location.status === 'asking'}
                  className="tap-area inline-flex min-h-8 items-center gap-1.5 rounded-full border border-border px-3 text-xs font-bold text-ink hover:bg-surface disabled:opacity-60"
                >
                  <LocateFixed className="h-3.5 w-3.5" aria-hidden />
                  {location.status === 'asking'
                    ? t('Περιμένω την άδεια…', 'Waiting for permission…')
                    : t('Χρήση της τοποθεσίας μου', 'Use my location')}
                </button>
              )}
            </div>

            {forecast ? (
              <>
                <Now forecast={forecast} />
                {nextHours.length > 0 && (
                  <section aria-label={t('Επόμενες ώρες', 'Next hours')}>
                    {/* A scrolling strip with no controls inside: it takes focus so keyboards can scroll it (axe). */}
                    <ol
                      // eslint-disable-next-line jsx-a11y/no-noninteractive-tabindex
                      tabIndex={0}
                      aria-label={t('Επόμενες ώρες, κύλισε οριζόντια', 'Next hours, scroll sideways')}
                      className="-mx-1 flex gap-1 overflow-x-auto rounded-xl pb-1 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent"
                    >
                      {nextHours.map((h) => {
                        const k = weatherKind(h.code);
                        return (
                          <li key={h.time} className="flex min-w-[3.25rem] flex-col items-center gap-1 rounded-xl px-1 py-2 text-xs">
                            <span className="font-medium text-ink-muted">{h.time.slice(11, 16)}</span>
                            <WeatherIcon kind={k} isDay={h.isDay} className="h-4 w-4" />
                            <span className="font-bold tabular-nums text-ink">{h.tempC}°</span>
                            <span className={cn('font-medium tabular-nums', h.rainChance >= 30 ? 'text-sky-700 dark:text-sky-300' : 'text-ink-muted')}>
                              {h.rainChance}%
                            </span>
                          </li>
                        );
                      })}
                    </ol>
                  </section>
                )}
                {nextDays.length > 0 && (
                  <section aria-label={t('Επόμενες μέρες', 'Next days')}>
                    <ul className="divide-y divide-border">
                      {nextDays.map((d) => {
                        const k = weatherKind(d.code);
                        return (
                          <li key={d.date} className="flex items-center gap-3 py-2 text-sm">
                            <span className="w-24 shrink-0 font-medium text-ink">{formatPlanWhenDay(d.date, language)}</span>
                            <WeatherIcon kind={k} className="h-4 w-4" />
                            <span className="flex-1 text-xs font-medium text-ink-muted">{t(WEATHER_LABEL[k].el, WEATHER_LABEL[k].en)}</span>
                            <span className="text-xs font-medium tabular-nums text-ink-muted">{d.rainChance}%</span>
                            <span className="w-16 text-right font-bold tabular-nums text-ink">
                              {d.maxC}° <span className="font-medium text-ink-muted">{d.minC}°</span>
                            </span>
                          </li>
                        );
                      })}
                    </ul>
                  </section>
                )}
              </>
            ) : status === 'loading' ? (
              <div role="status" className="h-24 animate-pulse rounded-xl bg-surface">
                <span className="sr-only">{t('Φόρτωση καιρού', 'Loading weather')}</span>
              </div>
            ) : (
              <p className="rounded-xl bg-surface p-3 text-sm font-medium text-ink">
                {t(
                  'Ο καιρός δεν είναι διαθέσιμος αυτή τη στιγμή. Δεν δείχνουμε εκτίμηση στη θέση του.',
                  'The weather is unavailable right now. We do not show a guess instead.',
                )}
              </p>
            )}

            {myPlans.length > 0 && (
              <section aria-labelledby="weather-plans-title">
                <h3 id="weather-plans-title" className="mb-1 text-xs font-bold text-ink-muted">
                  {t('Τα σχέδιά σου αυτή την εβδομάδα', 'Your plans this week')}
                </h3>
                <ul>
                  {myPlans.map((e) => (
                    <PlanWeatherRow key={e.id} event={e} onOpen={() => selectEvent(e)} />
                  ))}
                </ul>
              </section>
            )}

            <p className="text-2xs font-medium text-ink-muted">
              {forecast
                ? `${t('Πηγή: Open-Meteo · ενημέρωση', 'Source: Open-Meteo · updated')} ${new Date(forecast.fetchedAt).toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit', hour12: false })}`
                : t('Πηγή: Open-Meteo', 'Source: Open-Meteo')}
              {location.status === 'on' ? ` · ${t('η τοποθεσία σου μένει σε αυτή τη συσκευή', 'your location stays on this device')}` : ''}
            </p>
          </div>
        )}
      </div>
    </Modal>
  );
}
