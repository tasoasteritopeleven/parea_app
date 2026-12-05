import { useEffect, useMemo, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { ArrowLeft, CloudSun, Plus, Scale } from 'lucide-react';
import { Modal } from '../common/Modal';
import { useStore } from '../../store';
import { useCoverTone } from '../../hooks/useCoverTone';
import { useConditionsCoverTheme } from '../../hooks/useConditionsCoverTheme';
import { useLanguage } from '../../lib/i18n';
import { cn } from '../../lib/utils';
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
import { forecastAt, weatherKind, WEATHER_LABEL, worstHourBetween } from '../../lib/conditions/weather';
import { useForecast, useMyLocation } from '../../hooks/useConditions';
import { useDiscoverCardImageDepth } from '../../hooks/useDiscoverCardImageDepth';
import type { Event } from '../../types';
import { CompareEventSearchBox } from './CompareEventSearchBox';
import { ConditionsPhotoBackdrop } from './ConditionsPhotoBackdrop';
import { EventConditionsDeck } from './EventConditionsDeck';
import { MultiEventStudio } from './MultiEventStudio';
import { WeatherIcon } from './WeatherIcon';

/**
 * Small «☀ 18°» on a plan card: the forecast for that evening at a glance. A tap
 * opens the full-bleed photo-backed swipeable «Πριν πας» deck — with 1-tap
 * comparison or day-combo planning against any other event — or automatically
 * opens Plan B side-by-side comparison whenever the event is cancelled or faces rain risk.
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
  const navigate = useNavigate();
  const allEvents = useStore((s) => s.events);
  const groups = useStore((s) => s.groups);
  const location = useMyLocation();

  const [open, setOpen] = useState(false);
  const [comparedIds, setComparedIds] = useState<string[]>([event.id]);
  const [addingForCompare, setAddingForCompare] = useState(false);
  const [dropdownOpen, setDropdownOpen] = useState(false);
  const [query, setQuery] = useState('');
  const [multiTab, setMultiTab] = useState<'compare' | 'combo'>('compare');
  const [planBContext, setPlanBContext] = useState<Omit<PlanBCompareContext, 'onBackToOriginal'> | null>(null);
  const dismissedPlanBRef = useRef<Set<string>>(new Set());
  const inputRef = useRef<HTMLInputElement>(null);

  const { depth } = useDiscoverCardImageDepth();
  const { isPhotoBand } = useConditionsCoverTheme();
  const setting = eventSetting(event);
  const range = getEventDateRange(event);
  const start = range?.start ?? null;
  const end =
    range?.end ??
    (start ? new Date(start.getTime() + parseDurationHours(event.duration) * 3_600_000) : null);
  const soon =
    withinDays === undefined ||
    (start !== null && start.getTime() > Date.now() && start.getTime() - Date.now() < withinDays * 86_400_000);
  // Far-off events in a feed do not fetch at all.
  const { forecast } = useForecast(soon ? event.lat : undefined, soon ? event.lng : undefined);

  const hour = start && end ? worstHourBetween(forecast, start, end) : start ? forecastAt(forecast, start) : null;
  const advice = start ? buildAdvice({ setting, hour, start, end }) : null;
  const autoTrigger = detectPlanBTrigger({
    event,
    setting,
    hour,
    weatherRisk: advice?.weatherRisk,
  });

  const autoBackups = useMemo(
    () =>
      open && autoTrigger
        ? findBackupEvents({
            anchor: event,
            allEvents,
            groups,
            origin: location.position,
            limit: 3,
          })
        : [],
    [open, autoTrigger, event, allEvents, groups, location.position],
  );

  // Sync reset when modal closes or switches anchor event
  useEffect(() => {
    if (!open) {
      setComparedIds([event.id]);
      setAddingForCompare(false);
      setDropdownOpen(false);
      setQuery('');
      setMultiTab('compare');
      setPlanBContext(null);
      dismissedPlanBRef.current.clear();
    }
  }, [open, event.id]);

  // Auto-open Plan B comparison when the anchor event faces cancellation or rain risk
  useEffect(() => {
    if (!open || !autoTrigger || autoBackups.length === 0) return;
    if (comparedIds.length !== 1 || comparedIds[0] !== event.id) return;
    if (dismissedPlanBRef.current.has(event.id)) return;

    const compareList = selectPlanBCompareEvents(event, autoBackups, autoTrigger);
    if (compareList.length < 2) return;

    setComparedIds(compareList.map((e) => e.id));
    setMultiTab('compare');
    setPlanBContext({
      anchorEvent: event,
      trigger: autoTrigger,
      rainChance: hour?.rainChance ?? null,
      backups: autoBackups,
    });
  }, [open, comparedIds, autoTrigger, autoBackups, event, hour?.rainChance]);

  const searchableEvents = useMemo(
    () => (open ? getSearchableInPersonEvents(allEvents) : []),
    [open, allEvents],
  );

  const comparedEvents = useMemo(
    () => comparedIds.map((id) => allEvents.find((e) => e.id === id)).filter((e): e is Event => Boolean(e)),
    [comparedIds, allEvents],
  );

  const isMulti = comparedEvents.length >= 2;
  const activeSingleEvent = comparedEvents[0] ?? event;
  const coverTone = useCoverTone(activeSingleEvent);
  const sampledPhoto = !isMulti && !isPhotoBand;

  if (setting === 'online' || typeof event.lat !== 'number') return null;
  const kind = hour ? weatherKind(hour.code) : null;
  if (requireForecast && !hour) return null;

  const label =
    hour && kind
      ? t(
          `Πριν πας: ${hour.tempC}°, ${WEATHER_LABEL[kind].el.toLowerCase()}, βροχή ${hour.rainChance}%`,
          `Before you go: ${hour.tempC}°, ${WEATHER_LABEL[kind].en.toLowerCase()}, rain ${hour.rainChance}%`,
        )
      : t('Πριν πας: καιρός, διαδρομή, ποιοι πάνε', 'Before you go: weather, trip, who is going');

  const canAddMore = comparedEvents.length < MAX_COMPARE_EVENTS;
  const isActiveCancelled = !isLiveCatalogEvent(activeSingleEvent);

  const startAddingEvent = () => {
    if (!canAddMore) return;
    setAddingForCompare(true);
    setQuery('');
    setDropdownOpen(true);
  };

  const cancelAdding = () => {
    setAddingForCompare(false);
    setDropdownOpen(false);
    setQuery('');
  };

  const pickEvent = (ev: Event, preferredTab?: 'compare' | 'combo') => {
    const nextIds =
      comparedIds.includes(ev.id) || comparedIds.length >= MAX_COMPARE_EVENTS
        ? comparedIds
        : [...comparedIds, ev.id];
    setComparedIds(nextIds);
    setQuery('');
    setAddingForCompare(false);
    setDropdownOpen(false);

    if (preferredTab) {
      setMultiTab(preferredTab);
    } else if (comparedIds.length === 1) {
      const first = allEvents.find((e) => e.id === comparedIds[0]) ?? event;
      const sameDayNoOverlap = Boolean(first.date === ev.date && !eventsOverlap(first, ev));
      setMultiTab(sameDayNoOverlap ? 'combo' : 'compare');
    }
  };

  const removeCompared = (eventId: string) => {
    setComparedIds((prev) => {
      const next = prev.filter((id) => id !== eventId);
      if (next.length === 0) {
        dismissedPlanBRef.current.add(event.id);
        setPlanBContext(null);
        return [event.id];
      }
      if (next.length === 1) {
        dismissedPlanBRef.current.add(next[0]);
        setPlanBContext(null);
        setAddingForCompare(false);
        setDropdownOpen(false);
        setQuery('');
      }
      return next;
    });
  };

  const focusSingleEvent = (eventId: string) => {
    dismissedPlanBRef.current.add(eventId);
    dismissedPlanBRef.current.add(event.id);
    setPlanBContext(null);
    setComparedIds([eventId]);
    setAddingForCompare(false);
    setDropdownOpen(false);
    setQuery('');
  };

  const backToOriginalSingle = () => {
    dismissedPlanBRef.current.add(event.id);
    setPlanBContext(null);
    setComparedIds([event.id]);
    setAddingForCompare(false);
    setDropdownOpen(false);
    setQuery('');
  };

  const openPlanBManually = (
    backups: BackupEventSuggestion[],
    trigger: PlanBTrigger,
    rainChance?: number | null,
  ) => {
    const compareList = selectPlanBCompareEvents(activeSingleEvent, backups, trigger);
    if (compareList.length < 2) return;
    setComparedIds(compareList.map((e) => e.id));
    setMultiTab('compare');
    setPlanBContext({
      anchorEvent: activeSingleEvent,
      trigger,
      rainChance: rainChance ?? null,
      backups,
    });
    setAddingForCompare(false);
    setDropdownOpen(false);
    setQuery('');
  };

  const openEventPage = (targetId: string) => {
    setOpen(false);
    if (inPage && targetId === event.id) {
      window.setTimeout(
        () => document.getElementById('conditions')?.scrollIntoView({ behavior: 'smooth', block: 'start' }),
        60,
      );
    } else {
      navigate(`/events/${targetId}#conditions`);
    }
  };

  const modalTitle = isMulti
    ? multiTab === 'combo'
      ? t('Πλάνο ημέρας', 'Day Plan')
      : planBContext
        ? t('Πλάνο Β · Σύγκριση', 'Plan B · Compare')
        : t('Σύγκριση εκδηλώσεων', 'Compare events')
    : t('Πριν πας', 'Before you go');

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
          tone === 'photo'
            ? 'bg-black/45 text-white backdrop-blur-sm'
            : 'border border-border bg-surface-raised text-ink',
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

      <Modal
        open={open}
        onClose={() => setOpen(false)}
        title={modalTitle}
        size="lg"
        className={isMulti ? 'sm:max-w-2xl' : 'sm:max-w-xl'}
        flush={sampledPhoto}
        coverTone={sampledPhoto ? coverTone : undefined}
        backdrop={
          !isMulti && isPhotoBand ? (
            <ConditionsPhotoBackdrop
              event={activeSingleEvent}
              depth={depth}
              grayscale={isActiveCancelled}
              presentation="photo-band"
            />
          ) : undefined
        }
        headerOnPhoto={!isMulti && isPhotoBand}
      >
        {isMulti ? (
          <div className="space-y-4">
            <CompareEventSearchBox
              searchableEvents={searchableEvents}
              selectedEvents={comparedEvents}
              isAddMode
              canAddMore={canAddMore}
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

            <MultiEventStudio
              events={comparedEvents}
              multiTab={multiTab}
              onTabChange={setMultiTab}
              backLabel={t('Πίσω στο «Πριν πας»', 'Back to «Before you go»')}
              onBack={backToOriginalSingle}
              onRemove={removeCompared}
              onFocusSingle={focusSingleEvent}
              onOpenEvent={openEventPage}
              onRequestAdd={startAddingEvent}
              onNavigateChat={() => setOpen(false)}
              planBContext={
                planBContext
                  ? {
                      ...planBContext,
                      onBackToOriginal: backToOriginalSingle,
                    }
                  : undefined
              }
            />
          </div>
        ) : (
          <div className="space-y-3">
            {/* Sleek compare/combo trigger (expands in-place into smart search + same-slot/same-day suggestions) */}
            {addingForCompare ? (
              <CompareEventSearchBox
                searchableEvents={searchableEvents}
                selectedEvents={comparedEvents}
                isAddMode
                canAddMore={canAddMore}
                hasPhotoBackdrop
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
            ) : (
              <div className="flex items-center gap-2">
                {activeSingleEvent.id !== event.id && (
                  <button
                    type="button"
                    onClick={backToOriginalSingle}
                    className="tap-area inline-flex min-h-9 shrink-0 items-center gap-1 rounded-xl border border-white/25 bg-black/40 px-2.5 text-2xs font-semibold text-white backdrop-blur-md transition-colors hover:bg-black/60"
                  >
                    <ArrowLeft className="h-3.5 w-3.5" aria-hidden />
                    {t('Αρχική', 'Original')}
                  </button>
                )}
                <button
                  type="button"
                  onClick={startAddingEvent}
                  data-chip-compare-trigger=""
                  className="tap-area flex min-h-9 w-full items-center justify-between gap-2 rounded-xl border border-white/30 bg-surface-raised/90 px-3 text-xs font-semibold text-ink shadow-soft backdrop-blur-md transition-colors hover:bg-surface-raised"
                >
                  <span className="flex min-w-0 items-center gap-2">
                    <Scale className="h-3.5 w-3.5 shrink-0 text-accent" aria-hidden />
                    <span className="truncate">
                      {t('Σύγκριση ή συνδυασμός με άλλη εκδήλωση', 'Compare or combine with another event')}
                    </span>
                  </span>
                  <Plus className="h-4 w-4 shrink-0 text-accent" aria-hidden />
                </button>
              </div>
            )}

            <EventConditionsDeck
              key={activeSingleEvent.id}
              event={activeSingleEvent}
              compact
              bare={isPhotoBand}
              overlayChrome={sampledPhoto}
              imageDepth={sampledPhoto ? 'full' : depth}
              className={sampledPhoto ? 'rounded-none border-0 shadow-none' : undefined}
              headerLeft={<p className="truncate text-sm font-bold">{activeSingleEvent.title}</p>}
              onCompareBackups={openPlanBManually}
              footer={
                <button
                  type="button"
                  onClick={() => openEventPage(activeSingleEvent.id)}
                  className={cn(
                    'tap-area inline-flex min-h-9 w-full items-center justify-center rounded-full border text-xs font-bold transition-colors',
                    isPhotoBand
                      ? 'border-white/30 bg-surface-raised/90 text-ink shadow-soft backdrop-blur-md hover:bg-surface-raised'
                      : 'border-border bg-surface-raised text-ink hover:bg-surface',
                  )}
                >
                  {inPage && activeSingleEvent.id === event.id
                    ? t('Δες το στη σελίδα', 'See it on the page')
                    : t('Άνοιγμα εκδήλωσης', 'Open event')}
                </button>
              }
            />
          </div>
        )}
      </Modal>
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
