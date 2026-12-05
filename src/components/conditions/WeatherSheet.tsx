import { useEffect, useMemo, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { ArrowLeft, LocateFixed } from 'lucide-react';
import { Modal } from '../common/Modal';
import { useStore } from '../../store';
import type { ConditionsDeepLinkTarget } from '../../store/uiStore';
import { useLanguage } from '../../lib/i18n';
import { cn } from '../../lib/utils';
import { formatPlanWhen, formatPlanWhenDay } from '../../lib/dateLocale';
import { getEventDateRange } from '../../lib/eventCalendarExport';
import { isLiveCatalogEvent } from '../../lib/eventDisplay';
import { parseDurationHours } from '../../lib/miniOutings';
import { buildAdvice } from '../../lib/conditions/advice';
import {
  detectPlanBTrigger,
  findBackupEvents,
  selectPlanBCompareEvents,
  type BackupEventSuggestion,
  type PlanBCompareContext,
  type PlanBTrigger,
} from '../../lib/conditions/backupPlan';
import { eventsOverlap, MAX_COMPARE_EVENTS } from '../../lib/conditions/compare';
import { getSearchableInPersonEvents } from '../../lib/conditions/compareSuggestions';
import { eventSetting } from '../../lib/conditions/setting';
import { hourKey, weatherKind, WEATHER_LABEL, worstHourBetween, type Forecast } from '../../lib/conditions/weather';
import { useForecast, useMyLocation } from '../../hooks/useConditions';
import { useDiscoverCardImageDepth } from '../../hooks/useDiscoverCardImageDepth';
import type { Event } from '../../types';
import { useCoverTone } from '../../hooks/useCoverTone';
import { useConditionsCoverTheme } from '../../hooks/useConditionsCoverTheme';
import { CompareEventSearchBox } from './CompareEventSearchBox';
import { ConditionsPhotoBackdrop } from './ConditionsPhotoBackdrop';
import { EventConditionsDeck } from './EventConditionsDeck';
import { MultiEventStudio } from './MultiEventStudio';
import { WeatherIcon } from './WeatherIcon';

const LEVEL_DOT = { good: 'bg-emerald-500', watch: 'bg-amber-500', risk: 'bg-rose-500' } as const;

function PlanWeatherRow({ event, onOpen }: { event: Event; onOpen: () => void }) {
  const { t, language } = useLanguage();
  const { forecast } = useForecast(event.lat, event.lng);
  const setting = eventSetting(event);
  const range = getEventDateRange(event);
  const start = range?.start ?? null;
  const end = range?.end ?? (start ? new Date(start.getTime() + parseDurationHours(event.duration) * 3_600_000) : null);
  const hour = start && end ? worstHourBetween(forecast, start, end) : null;
  const kind = hour ? weatherKind(hour.code) : null;
  const advice = start ? buildAdvice({ setting, hour, start }) : null;
  const trigger = detectPlanBTrigger({ event, setting, hour, weatherRisk: advice?.weatherRisk });
  const dotCls =
    trigger === 'cancelled'
      ? 'bg-rose-500'
      : advice
        ? LEVEL_DOT[advice.level]
        : 'bg-border';
  return (
    <li>
      <button type="button" onClick={onOpen} className="flex w-full items-center gap-3 rounded-xl px-2 py-2 text-left hover:bg-surface">
        <span className={cn('h-2.5 w-2.5 shrink-0 rounded-full', dotCls)} aria-hidden />
        <span className="min-w-0 flex-1">
          <span className="block truncate text-sm font-bold text-ink">{event.title}</span>
          <span className="block text-xs font-medium text-ink-muted">
            {formatPlanWhen(event.date, event.time, language)}
            {trigger && (
              <span
                className={cn(
                  'ml-1.5 font-semibold',
                  trigger === 'cancelled'
                    ? 'text-rose-600 dark:text-rose-400'
                    : 'text-amber-700 dark:text-amber-400',
                )}
              >
                · {trigger === 'cancelled' ? t('Ακυρώθηκε → Πλάνο Β', 'Cancelled → Plan B') : t('Βροχή → Πλάνο Β', 'Rain → Plan B')}
              </span>
            )}
          </span>
        </span>
        {trigger === 'cancelled' ? (
          <span className="shrink-0 text-xs font-bold text-rose-600 dark:text-rose-400">
            {t('Πλάνο Β', 'Plan B')}
          </span>
        ) : hour && kind ? (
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
 *   full-bleed photo-backed swipeable «Πριν πας» deck directly.
 * - Top-right `+` flow to add 2–4 events (surfacing both overlapping same-slot
 *   alternatives and non-overlapping same-day combinable stops!) with a crisp
 *   2-tab switcher between «Σύγκριση» (side-by-side decision matrix) and
 *   «Πλάνο ημέρας» (chronological Day Combo Planner with venue-to-venue transit).
 * - Default city / near-you weather overview (now, next hours, next days, your plans).
 */
export function WeatherSheet({
  open,
  onClose,
  initialTarget = null,
}: {
  open: boolean;
  onClose: () => void;
  initialTarget?: ConditionsDeepLinkTarget | null;
}) {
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
  const [comparedIds, setComparedIds] = useState<string[]>([]);
  const [addingForCompare, setAddingForCompare] = useState(false);
  const [multiTab, setMultiTab] = useState<'compare' | 'combo'>('compare');
  const [planBContext, setPlanBContext] = useState<Omit<PlanBCompareContext, 'onBackToOriginal'> | null>(null);
  const dismissedPlanBRef = useRef<Set<string>>(new Set());
  const appliedTargetIdRef = useRef<number | null>(null);
  const inputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (!open) {
      setQuery('');
      setDropdownOpen(false);
      setComparedIds([]);
      setAddingForCompare(false);
      setMultiTab('compare');
      setPlanBContext(null);
      dismissedPlanBRef.current.clear();
      appliedTargetIdRef.current = null;
      return;
    }
    if (!initialTarget || appliedTargetIdRef.current === initialTarget.requestId) return;
    appliedTargetIdRef.current = initialTarget.requestId;

    if (initialTarget.planB && initialTarget.eventId) {
      const anchor = events.find((e) => e.id === initialTarget.eventId);
      if (anchor) {
        const backups = findBackupEvents({
          anchor,
          allEvents: events,
          groups,
          origin: location.position,
          limit: 3,
        });
        const compareList = backups.length > 0 ? selectPlanBCompareEvents(anchor, backups, 'proactive') : [];
        if (compareList.length >= 2) {
          setComparedIds(compareList.map((e) => e.id));
          setMultiTab('compare');
          setPlanBContext({
            anchorEvent: anchor,
            trigger: detectPlanBTrigger({ event: anchor, setting: eventSetting(anchor) }) ?? 'proactive',
            rainChance: null,
            backups,
          });
          return;
        }
        setComparedIds([anchor.id]);
        setQuery(anchor.title);
      }
      return;
    }

    if (initialTarget.compareIds && initialTarget.compareIds.length >= 2) {
      setComparedIds(initialTarget.compareIds.slice(0, MAX_COMPARE_EVENTS));
      setMultiTab(initialTarget.multiTab ?? 'compare');
      setPlanBContext(null);
      setQuery('');
      return;
    }

    if (initialTarget.eventId) {
      const ev = events.find((e) => e.id === initialTarget.eventId);
      if (ev) {
        if (initialTarget.sectionId && initialTarget.sectionId !== 'plan_b') {
          dismissedPlanBRef.current.add(ev.id);
        }
        setComparedIds([ev.id]);
        setPlanBContext(null);
        setQuery(ev.title);
      }
    }
  }, [open, initialTarget, events, groups, location.position]);

  const comparedEvents = useMemo(
    () => comparedIds.map((id) => events.find((e) => e.id === id)).filter((e): e is Event => Boolean(e)),
    [comparedIds, events],
  );
  const isMulti = comparedEvents.length >= 2;
  const singleEvent = comparedEvents.length === 1 ? comparedEvents[0] : null;
  const canAddMore = comparedEvents.length < MAX_COMPARE_EVENTS;

  // Watch the active single event for cancellation or rain risk → auto-open Plan B comparison
  const { forecast: singleForecast } = useForecast(
    singleEvent && typeof singleEvent.lat === 'number' ? singleEvent.lat : undefined,
    singleEvent && typeof singleEvent.lng === 'number' ? singleEvent.lng : undefined,
  );

  useEffect(() => {
    if (!open || !singleEvent) return;
    if (dismissedPlanBRef.current.has(singleEvent.id)) return;
    const setting = eventSetting(singleEvent);
    const range = getEventDateRange(singleEvent);
    const start = range?.start ?? null;
    const end =
      range?.end ??
      (start ? new Date(start.getTime() + parseDurationHours(singleEvent.duration) * 3_600_000) : null);
    const hour = start && end ? worstHourBetween(singleForecast, start, end) : null;
    const advice = start ? buildAdvice({ setting, hour, start, end }) : null;
    const trigger = detectPlanBTrigger({
      event: singleEvent,
      setting,
      hour,
      weatherRisk: advice?.weatherRisk,
    });
    if (!trigger) return;

    const backups = findBackupEvents({
      anchor: singleEvent,
      allEvents: events,
      groups,
      origin: location.position,
      limit: 3,
    });
    const compareList = selectPlanBCompareEvents(singleEvent, backups, trigger);
    if (backups.length === 0 || compareList.length < 2) return;

    setComparedIds(compareList.map((e) => e.id));
    setMultiTab('compare');
    setPlanBContext({
      anchorEvent: singleEvent,
      trigger,
      rainChance: hour?.rainChance ?? null,
      backups,
    });
    setQuery('');
    setAddingForCompare(false);
    setDropdownOpen(false);
  }, [open, singleEvent, singleForecast, events, groups, location.position]);

  const searchableEvents = useMemo(() => getSearchableInPersonEvents(events), [events]);

  const isAddMode = addingForCompare || isMulti;

  const pickEvent = (ev: Event, preferredTab?: 'compare' | 'combo') => {
    if (isAddMode && comparedIds.length > 0) {
      const nextIds =
        comparedIds.includes(ev.id) || comparedIds.length >= MAX_COMPARE_EVENTS
          ? comparedIds
          : [...comparedIds, ev.id];
      setComparedIds(nextIds);
      setQuery('');

      if (preferredTab) {
        setMultiTab(preferredTab);
      } else if (comparedIds.length === 1) {
        // Smart default: non-overlapping same-day events open straight into Day Plan; overlapping opens Compare.
        const first = events.find((e) => e.id === comparedIds[0]);
        const sameDayNoOverlap = Boolean(first && first.date === ev.date && !eventsOverlap(first, ev));
        setMultiTab(sameDayNoOverlap ? 'combo' : 'compare');
      }
    } else {
      setComparedIds([ev.id]);
      setQuery(ev.title);
    }
    setAddingForCompare(false);
    setDropdownOpen(false);
  };

  const startAddingEvent = () => {
    if (!canAddMore) return;
    setAddingForCompare(true);
    setQuery('');
    setDropdownOpen(true);
  };

  const cancelAdding = () => {
    setAddingForCompare(false);
    setDropdownOpen(false);
    setQuery(singleEvent?.title ?? '');
  };

  const openPlanBComparison = (
    anchor: Event,
    backups: BackupEventSuggestion[],
    trigger: PlanBTrigger,
    rainChance?: number | null,
  ) => {
    const compareList = selectPlanBCompareEvents(anchor, backups, trigger);
    if (compareList.length < 2) return;
    setComparedIds(compareList.map((e) => e.id));
    setMultiTab('compare');
    setPlanBContext({
      anchorEvent: anchor,
      trigger,
      rainChance: rainChance ?? null,
      backups,
    });
    setQuery('');
    setAddingForCompare(false);
    setDropdownOpen(false);
  };

  const removeCompared = (eventId: string) => {
    setComparedIds((prev) => {
      const next = prev.filter((id) => id !== eventId);
      if (next.length === 1) {
        const remaining = events.find((e) => e.id === next[0]);
        if (remaining) dismissedPlanBRef.current.add(remaining.id);
        setPlanBContext(null);
        setQuery(remaining?.title ?? '');
      } else if (next.length === 0) {
        setPlanBContext(null);
        setQuery('');
      }
      return next;
    });
  };

  const focusSingleEvent = (eventId: string) => {
    const ev = events.find((e) => e.id === eventId);
    if (!ev) return;
    dismissedPlanBRef.current.add(ev.id);
    setPlanBContext(null);
    setComparedIds([ev.id]);
    setQuery(ev.title);
    setAddingForCompare(false);
    setDropdownOpen(false);
  };

  const clearAll = () => {
    setComparedIds([]);
    setPlanBContext(null);
    setQuery('');
    setAddingForCompare(false);
    setDropdownOpen(false);
    setMultiTab('compare');
  };

  const nowKey = hourKey(new Date());
  const nextHours = forecast ? forecast.hours.filter((h) => h.time >= nowKey).filter((_, i) => i % 2 === 0).slice(0, 8) : [];
  const nextDays = forecast ? forecast.days.slice(0, 5) : [];
  const weekAhead = Date.now() + 7 * 86_400_000;
  const myPlans = me
    ? groups
        .filter((g) => g.members.includes(me.id))
        .map((g) => {
          const ev = events.find((e) => e.id === g.eventId);
          if (!ev || eventSetting(ev) === 'online') return null;
          // Keep active groups for live events, AND keep cancelled upcoming events so Plan B triggers immediately
          if (isLiveCatalogEvent(ev) && g.status !== 'pending' && g.status !== 'confirmed') return null;
          return ev;
        })
        .filter((e): e is Event => Boolean(e))
        .filter((e) => {
          const s = getEventDateRange(e)?.start.getTime() ?? 0;
          return s > Date.now() && s < weekAhead;
        })
        .sort((a, b) => (getEventDateRange(a)?.start.getTime() ?? 0) - (getEventDateRange(b)?.start.getTime() ?? 0))
        .filter((e, i, list) => list.findIndex((x) => x.id === e.id) === i)
        .slice(0, 3)
    : [];

  const hasPhotoBackdrop = Boolean(singleEvent);
  const coverTone = useCoverTone(singleEvent);
  const sampledPhoto = hasPhotoBackdrop && !isPhotoBand;

  const modalTitle = isMulti
    ? multiTab === 'combo'
      ? t('Πλάνο ημέρας', 'Day Plan')
      : planBContext
        ? t('Πλάνο Β · Σύγκριση', 'Plan B · Compare')
        : t('Σύγκριση εκδηλώσεων', 'Compare events')
    : singleEvent
      ? t('Πριν πας', 'Before you go')
      : t('Καιρός', 'Weather');

  return (
    <Modal
      open={open}
      onClose={onClose}
      title={modalTitle}
      size={isMulti || singleEvent ? 'lg' : 'md'}
      className={isMulti ? 'sm:max-w-2xl' : singleEvent ? 'sm:max-w-xl' : undefined}
      flush={sampledPhoto}
      coverTone={sampledPhoto ? coverTone : undefined}
      backdrop={
        singleEvent && isPhotoBand ? (
          <ConditionsPhotoBackdrop
            event={singleEvent}
            depth={depth}
            grayscale={!isLiveCatalogEvent(singleEvent)}
            presentation="photo-band"
          />
        ) : undefined
      }
      headerOnPhoto={hasPhotoBackdrop && isPhotoBand}
    >
      <div className="space-y-4" data-weather-sheet="">
        {/* Top bar: Search autocomplete + top-right `+` compare/combo trigger */}
        <CompareEventSearchBox
          searchableEvents={searchableEvents}
          selectedEvents={comparedEvents}
          isAddMode={isAddMode}
          canAddMore={canAddMore}
          hasPhotoBackdrop={hasPhotoBackdrop}
          query={query}
          onQueryChange={setQuery}
          dropdownOpen={dropdownOpen}
          onDropdownOpenChange={setDropdownOpen}
          addingForCompare={addingForCompare}
          onStartAdding={startAddingEvent}
          onCancelAdding={cancelAdding}
          onPickEvent={pickEvent}
          inputRef={inputRef}
        />

        {/* MODE A: Multi-Event Studio (Compare + Day Combo Planner) */}
        {isMulti ? (
          <MultiEventStudio
            events={comparedEvents}
            multiTab={multiTab}
            onTabChange={setMultiTab}
            backLabel={t('Καιρός πόλης', 'City weather')}
            onBack={clearAll}
            onRemove={removeCompared}
            onFocusSingle={focusSingleEvent}
            onOpenEvent={(id) => {
              onClose();
              navigate(`/events/${id}#conditions`);
            }}
            onRequestAdd={startAddingEvent}
            onNavigateChat={onClose}
            planBContext={
              planBContext
                ? {
                    ...planBContext,
                    onBackToOriginal: () => focusSingleEvent(planBContext.anchorEvent.id),
                  }
                : undefined
            }
          />
        ) : singleEvent ? (
          /* MODE B: Single event full-bleed photo-backed swipeable deck */
          <div className="space-y-3">
            <div className="flex items-center justify-between gap-2">
              <button
                type="button"
                onClick={clearAll}
                className="tap-area inline-flex min-h-7 items-center gap-1.5 rounded-full border border-white/25 bg-black/35 px-2.5 text-2xs font-semibold text-white backdrop-blur-md transition-colors hover:bg-black/55"
              >
                <ArrowLeft className="h-3 w-3" aria-hidden />
                {t('Καιρός πόλης', 'City weather')}
              </button>
              <span className="truncate text-2xs font-semibold text-white/95 drop-shadow-[0_1px_2px_rgba(0,0,0,0.75)]">
                {formatPlanWhen(singleEvent.date, singleEvent.time, language)}
              </span>
            </div>

            <EventConditionsDeck
              key={singleEvent.id}
              event={singleEvent}
              compact
              bare={isPhotoBand}
              overlayChrome={sampledPhoto}
              imageDepth={sampledPhoto ? 'full' : depth}
              className={sampledPhoto ? 'rounded-none border-0 shadow-none' : undefined}
              initialPane={initialTarget?.pane}
              focusSection={initialTarget?.sectionId}
              deepLinkNonce={initialTarget?.requestId}
              headerLeft={<p className="truncate text-sm font-bold">{singleEvent.title}</p>}
              onCompareBackups={(backups, trigger, rainChance) =>
                openPlanBComparison(singleEvent, backups, trigger, rainChance)
              }
              footer={
                <button
                  type="button"
                  onClick={() => {
                    onClose();
                    navigate(`/events/${singleEvent.id}#conditions`);
                  }}
                  className={cn(
                    'tap-area inline-flex min-h-9 w-full items-center justify-center rounded-full border text-xs font-bold transition-colors',
                    isPhotoBand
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
          /* MODE C: Default city / near-you weather overview */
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
                    <PlanWeatherRow key={e.id} event={e} onOpen={() => pickEvent(e)} />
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
