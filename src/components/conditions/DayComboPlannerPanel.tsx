import { useMemo, useState } from 'react';
import { toast } from 'sonner';
import {
  AlertTriangle,
  Backpack,
  CalendarPlus,
  Car,
  Check,
  CheckCircle2,
  Clock,
  ExternalLink,
  Footprints,
  MapPin,
  Navigation,
  Plus,
  Scale,
  Shirt,
  X,
} from 'lucide-react';
import { EventCoverImg } from '../common/EventCoverImg';
import { useLanguage } from '../../lib/i18n';
import { cn } from '../../lib/utils';
import { formatPlanWhenDay } from '../../lib/dateLocale';
import { getEventDateRange } from '../../lib/eventCalendarExport';
import { isLiveCatalogEvent } from '../../lib/eventDisplay';
import { MAX_COMPARE_EVENTS } from '../../lib/conditions/compare';
import {
  buildDayComboPlan,
  downloadComboPlanIcs,
  formatCompactMinutes,
  type ComboLegStatus,
} from '../../lib/conditions/comboPlanner';
import { formatEuroRange } from '../../lib/conditions/outingCost';
import { TRAFFIC_LABEL, type TrafficLevel } from '../../lib/conditions/traffic';
import { weatherKind } from '../../lib/conditions/weather';
import { useForecast, useTravelTime } from '../../hooks/useConditions';
import type { Event } from '../../types';
import { WeatherIcon } from './WeatherIcon';

const hm = (d: Date) =>
  `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;

const STATUS_BANNER: Record<ComboLegStatus, string> = {
  comfortable: 'border-emerald-500/35 bg-emerald-500/10 text-emerald-900 dark:text-emerald-200',
  snug: 'border-amber-500/35 bg-amber-500/10 text-amber-900 dark:text-amber-200',
  tight: 'border-amber-500/45 bg-amber-500/15 text-amber-900 dark:text-amber-200',
  overlap: 'border-rose-500/40 bg-rose-500/10 text-rose-900 dark:text-rose-200',
  next_day: 'border-border bg-surface text-ink',
};

const STATUS_DOT: Record<ComboLegStatus, string> = {
  comfortable: 'bg-emerald-500',
  snug: 'bg-amber-500',
  tight: 'bg-amber-600',
  overlap: 'bg-rose-500',
  next_day: 'bg-accent',
};

const TRAFFIC_DOT: Record<TrafficLevel, string> = {
  light: 'bg-emerald-500',
  moderate: 'bg-amber-500',
  heavy: 'bg-rose-500',
};

const TRAFFIC_TEXT: Record<TrafficLevel, string> = {
  light: 'text-emerald-700 dark:text-emerald-400',
  moderate: 'text-amber-700 dark:text-amber-400',
  heavy: 'text-rose-700 dark:text-rose-400',
};

function coordsOf(event: Event | undefined): { lat: number; lng: number } | null {
  return event && typeof event.lat === 'number' && typeof event.lng === 'number'
    ? { lat: event.lat, lng: event.lng }
    : null;
}

interface DayComboPlannerPanelProps {
  events: Event[];
  onRemove: (eventId: string) => void;
  onFocusSingle: (eventId: string) => void;
  onOpenEvent: (eventId: string) => void;
  onRequestAdd: () => void;
  onSwitchToCompare: () => void;
}

/**
 * Minimalist, chronological Day Combo Planner («Πλάνο Ημέρας»):
 * Computes real venue-to-venue travel time, traffic level, rain cushion,
 * exact departure clock from each stop, spare break time, outfit/gear change
 * alerts, interactive unified packing checklist, and 1-tap `.ics` calendar export.
 */
export function DayComboPlannerPanel({
  events,
  onRemove,
  onFocusSingle,
  onOpenEvent,
  onRequestAdd,
  onSwitchToCompare,
}: DayComboPlannerPanelProps) {
  const { t, language } = useLanguage();
  const isGreek = language === 'el';
  const [packedIds, setPackedIds] = useState<Record<string, boolean>>({});

  // Chronologically sort up to 4 stops so transit legs always match real order.
  const ordered = useMemo(() => {
    return [...events.slice(0, MAX_COMPARE_EVENTS)].sort((a, b) => {
      const as = getEventDateRange(a)?.start.getTime() ?? Number.MAX_SAFE_INTEGER;
      const bs = getEventDateRange(b)?.start.getTime() ?? Number.MAX_SAFE_INTEGER;
      return as - bs;
    });
  }, [events]);

  // Fixed 4 forecast slots + 3 consecutive venue-to-venue travel slots (Rules of Hooks compliant).
  const f0 = useForecast(ordered[0]?.lat, ordered[0]?.lng);
  const f1 = useForecast(ordered[1]?.lat, ordered[1]?.lng);
  const f2 = useForecast(ordered[2]?.lat, ordered[2]?.lng);
  const f3 = useForecast(ordered[3]?.lat, ordered[3]?.lng);

  const start1 = useMemo(() => (ordered[1] ? getEventDateRange(ordered[1])?.start ?? null : null), [ordered]);
  const start2 = useMemo(() => (ordered[2] ? getEventDateRange(ordered[2])?.start ?? null : null), [ordered]);
  const start3 = useMemo(() => (ordered[3] ? getEventDateRange(ordered[3])?.start ?? null : null), [ordered]);

  const leg0 = useTravelTime(coordsOf(ordered[0]), coordsOf(ordered[1]), start1);
  const leg1 = useTravelTime(coordsOf(ordered[1]), coordsOf(ordered[2]), start2);
  const leg2 = useTravelTime(coordsOf(ordered[2]), coordsOf(ordered[3]), start3);

  const plan = useMemo(() => {
    const forecasts = [f0.forecast, f1.forecast, f2.forecast, f3.forecast];
    const inputs = ordered.map((event, idx) => ({ event, forecast: forecasts[idx] }));
    return buildDayComboPlan(inputs, [leg0, leg1, leg2]);
  }, [ordered, f0.forecast, f1.forecast, f2.forecast, f3.forecast, leg0, leg1, leg2]);

  const togglePacked = (id: string) => {
    setPackedIds((prev) => ({ ...prev, [id]: !prev[id] }));
  };

  const packedCount = plan.combinedGear.filter((g) => packedIds[g.id]).length;

  const handleExportIcs = () => {
    if (downloadComboPlanIcs(plan, isGreek)) {
      toast.success(
        t('Το πλάνο ημέρας αποθηκεύτηκε για το ημερολόγιό σου', 'Day plan exported to your calendar'),
      );
    }
  };

  return (
    <div className="space-y-3.5" data-day-combo-planner="">
      {/* 1. Top Verdict & 3-Metric Summary Card */}
      <div
        className={cn('rounded-2xl border p-3.5 shadow-soft', STATUS_BANNER[plan.overallStatus])}
        data-combo-status={plan.overallStatus}
      >
        <div className="flex flex-wrap items-start justify-between gap-2">
          <div className="min-w-0 flex-1">
            <p className="flex items-center gap-2 text-xs font-bold">
              <span className={cn('h-2 w-2 shrink-0 rounded-full', STATUS_DOT[plan.overallStatus])} aria-hidden />
              {t(plan.headlineEl, plan.headlineEn)}
            </p>
            <p className="mt-1 text-xs font-medium leading-snug opacity-90">
              {t(plan.detailEl, plan.detailEn)}
            </p>
          </div>

          {plan.overallStatus === 'overlap' && (
            <button
              type="button"
              onClick={onSwitchToCompare}
              className="tap-area inline-flex min-h-7 shrink-0 items-center gap-1 rounded-full bg-surface-raised px-2.5 text-2xs font-bold text-ink shadow-soft transition-colors hover:bg-surface"
            >
              <Scale className="h-3 w-3 text-accent" aria-hidden />
              {t('Σύγκριση', 'Compare')}
            </button>
          )}
        </div>

        {/* Clean 3-column inline summary strip */}
        <div className="mt-3 grid grid-cols-3 divide-x divide-current/15 border-t border-current/15 pt-2.5 text-center tabular-nums">
          <div className="px-1">
            <span className="block text-2xs font-medium opacity-75">
              {t('Μετακινήσεις', 'Transit')}
            </span>
            <span className="mt-0.5 block text-xs font-bold">
              {plan.totalTransitMinutes > 0
                ? `~${formatCompactMinutes(plan.totalTransitMinutes, isGreek)}`
                : '—'}
            </span>
            {plan.totalTransitKm > 0 && (
              <span className="block text-2xs font-medium opacity-75">
                {plan.totalTransitKm.toFixed(1)} km
              </span>
            )}
          </div>

          <div className="px-1">
            <span className="block text-2xs font-medium opacity-75">
              {t('Κόστος εξόδου', 'Outing cost')}
            </span>
            <span className="mt-0.5 block text-xs font-bold">
              {formatEuroRange(plan.estimatedTotalMinEur, plan.estimatedTotalMaxEur, isGreek)}
            </span>
            <span className="block truncate text-2xs font-medium opacity-75">
              {plan.combinedCostEur === 0
                ? t('Χωρίς εισιτήριο', 'Free tickets')
                : t(`Εισιτήρια €${plan.combinedCostEur}`, `Tickets €${plan.combinedCostEur}`)}
            </span>
          </div>

          <div className="px-1">
            <span className="block text-2xs font-medium opacity-75">
              {plan.sameDayAll ? t('Ωράριο', 'Day span') : t('Διάρκεια', 'Span')}
            </span>
            <span className="mt-0.5 block text-xs font-bold">
              {plan.sameDayAll && plan.daySpanStart && plan.daySpanEnd
                ? `${hm(plan.daySpanStart)}–${hm(plan.daySpanEnd)}`
                : t(
                    `${new Set(plan.stops.map((s) => s.event.date)).size} μέρες`,
                    `${new Set(plan.stops.map((s) => s.event.date)).size} days`,
                  )}
            </span>
            {plan.sameDayAll && plan.daySpanStart && (
              <span className="block truncate text-2xs font-medium opacity-75">
                {formatPlanWhenDay(plan.stops[0].event.date, language)}
              </span>
            )}
          </div>
        </div>
      </div>

      {/* 2. Chronological Timeline: Event Stops & Venue-to-Venue Transit Connectors */}
      <ol className="relative space-y-0" aria-label={t('Χρονοδιάγραμμα πλάνου', 'Day combo timeline')}>
        {plan.stops.map((stop, idx) => {
          const leg = plan.legs[idx];
          const kind = stop.hour ? weatherKind(stop.hour.code) : null;
          const isLast = idx === plan.stops.length - 1;

          return (
            <li key={stop.event.id} className="relative">
              {/* Stop Card */}
              <div className="flex items-stretch gap-2.5">
                {/* Timeline rail + step badge */}
                <div className="flex flex-col items-center">
                  <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-accent text-2xs font-extrabold tabular-nums text-accent-fg shadow-soft">
                    {idx + 1}
                  </span>
                  {!isLast && <span className="my-1 w-0.5 flex-1 rounded-full bg-border-strong" aria-hidden />}
                </div>

                {/* Event Stop Content */}
                <div className="mb-1 min-w-0 flex-1 rounded-2xl border border-border bg-surface-raised p-3 shadow-soft">
                  <div className="flex items-start gap-2.5">
                    <button
                      type="button"
                      onClick={() => onFocusSingle(stop.event.id)}
                      className="h-12 w-12 shrink-0 overflow-hidden rounded-xl border border-border/70 bg-surface"
                      title={t('Δες αναλυτικά «Πριν πας»', 'Inspect full «Before you go»')}
                    >
                      <EventCoverImg
                        event={stop.event}
                        alt=""
                        className={cn(
                          'h-full w-full object-cover',
                          !isLiveCatalogEvent(stop.event) && 'grayscale',
                        )}
                      />
                    </button>

                    <div className="min-w-0 flex-1">
                      <div className="flex items-start justify-between gap-2">
                        <button
                          type="button"
                          onClick={() => onOpenEvent(stop.event.id)}
                          className="min-w-0 text-left text-xs font-bold leading-snug text-ink hover:text-accent-strong"
                        >
                          <span className="line-clamp-1">{stop.event.title}</span>
                        </button>
                        <button
                          type="button"
                          onClick={() => onRemove(stop.event.id)}
                          aria-label={t(`Αφαίρεση ${stop.event.title}`, `Remove ${stop.event.title}`)}
                          className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full text-ink-muted transition-colors hover:bg-surface hover:text-ink"
                        >
                          <X className="h-3.5 w-3.5" aria-hidden />
                        </button>
                      </div>

                      <div className="mt-1 flex flex-wrap items-center gap-x-2.5 gap-y-1 text-2xs font-semibold text-ink-muted tabular-nums">
                        <span className="inline-flex items-center gap-1 text-ink">
                          <Clock className="h-3 w-3 text-accent" aria-hidden />
                          {hm(stop.start)} – {hm(stop.end)}
                        </span>
                        {!plan.sameDayAll && (
                          <span>{formatPlanWhenDay(stop.event.date, language)}</span>
                        )}
                        {stop.event.locationArea && (
                          <span className="inline-flex items-center gap-0.5 truncate">
                            <MapPin className="h-3 w-3 shrink-0" aria-hidden />
                            {stop.event.locationArea}
                          </span>
                        )}
                        {stop.hour && kind && (
                          <span className="inline-flex items-center gap-1 text-ink">
                            <WeatherIcon kind={kind} isDay={stop.hour.isDay} className="h-3.5 w-3.5" />
                            {stop.hour.tempC}°
                            {stop.hour.rainChance >= 30 && ` · ${stop.hour.rainChance}%`}
                          </span>
                        )}
                      </div>
                    </div>
                  </div>
                </div>
              </div>

              {/* Transition Connector Card between stop[idx] and stop[idx+1] */}
              {leg && (
                <div className="flex items-stretch gap-2.5">
                  <div className="flex w-6 shrink-0 flex-col items-center">
                    <span className="h-full w-0.5 rounded-full bg-border-strong" aria-hidden />
                  </div>

                  <div className="my-2 min-w-0 flex-1" data-combo-leg={leg.status}>
                    {!leg.sameDay ? (
                      <div className="inline-flex items-center gap-1.5 rounded-full border border-border bg-surface px-3 py-1 text-2xs font-semibold text-ink-muted">
                        <Clock className="h-3 w-3 text-accent" aria-hidden />
                        {leg.daysApart === 1
                          ? t('Επόμενη μέρα (+1 μέρα)', 'Next day (+1 day)')
                          : t(`+${leg.daysApart} μέρες αργότερα`, `+${leg.daysApart} days later`)}
                      </div>
                    ) : (
                      <div
                        className={cn(
                          'space-y-2 rounded-2xl border p-3',
                          leg.status === 'overlap'
                            ? 'border-rose-500/40 bg-rose-500/10'
                            : leg.status === 'tight'
                              ? 'border-amber-500/40 bg-amber-500/10'
                              : leg.status === 'snug'
                                ? 'border-amber-500/30 bg-surface'
                                : 'border-border/80 bg-surface',
                        )}
                      >
                        {/* Transit distance, time, traffic & A→B navigation */}
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-xs">
                            {leg.travel ? (
                              <span className="inline-flex items-center gap-1.5 font-bold tabular-nums text-ink">
                                {leg.travel.mode === 'walk' ? (
                                  <Footprints className="h-3.5 w-3.5 text-accent" aria-hidden />
                                ) : (
                                  <Car className="h-3.5 w-3.5 text-accent" aria-hidden />
                                )}
                                ~{formatCompactMinutes(leg.effectiveTransitMinutes, isGreek)} · {leg.travel.km.toFixed(1)} km
                              </span>
                            ) : (
                              <span className="font-semibold text-ink-muted">
                                {t('Ενδιάμεση μετάβαση', 'Transition leg')}
                              </span>
                            )}

                            <span className={cn('inline-flex items-center gap-1 text-2xs font-semibold', TRAFFIC_TEXT[leg.traffic])}>
                              <span className={cn('h-1.5 w-1.5 rounded-full', TRAFFIC_DOT[leg.traffic])} aria-hidden />
                              {t(TRAFFIC_LABEL[leg.traffic].el, TRAFFIC_LABEL[leg.traffic].en)}
                            </span>

                            {leg.rainExtraMinutes > 0 && (
                              <span className="text-2xs font-semibold text-sky-700 dark:text-sky-300">
                                {t(`+${leg.rainExtraMinutes}′ βροχή`, `+${leg.rainExtraMinutes}m rain`)}
                              </span>
                            )}
                          </div>

                          {leg.directionsHref && (
                            <a
                              href={leg.directionsHref}
                              target="_blank"
                              rel="noopener noreferrer"
                              className="tap-area inline-flex min-h-7 shrink-0 items-center gap-1 rounded-full border border-border bg-surface-raised px-2.5 text-2xs font-bold text-ink transition-colors hover:border-accent/50 hover:text-accent-strong"
                            >
                              <Navigation className="h-3 w-3 text-accent" aria-hidden />
                              {t('Διαδρομή', 'Route')}
                              <ExternalLink className="h-2.5 w-2.5 opacity-60" aria-hidden />
                            </a>
                          )}
                        </div>

                        {/* Departure timing & spare gap breakdown */}
                        <div className="grid grid-cols-1 gap-1.5 border-t border-border/70 pt-2 sm:grid-cols-2">
                          <div className="flex items-center gap-1.5 text-2xs">
                            {leg.status === 'overlap' || leg.status === 'tight' ? (
                              <AlertTriangle className="h-3.5 w-3.5 shrink-0 text-amber-600 dark:text-amber-400" aria-hidden />
                            ) : (
                              <CheckCircle2 className="h-3.5 w-3.5 shrink-0 text-emerald-600 dark:text-emerald-400" aria-hidden />
                            )}
                            <span className="text-ink-muted">{t('Αναχώρηση από 1η:', 'Leave stop 1:')}</span>
                            <span
                              className={cn(
                                'font-bold tabular-nums',
                                leg.leaveEarlyMinutes > 0
                                  ? 'text-amber-800 dark:text-amber-300'
                                  : 'text-ink',
                              )}
                            >
                              {leg.leaveFirstAt ? hm(leg.leaveFirstAt) : '—'}
                              {leg.leaveEarlyMinutes > 0 &&
                                ` (${t(`-${formatCompactMinutes(leg.leaveEarlyMinutes, true)} νωρίτερα`, `-${formatCompactMinutes(leg.leaveEarlyMinutes, false)} early`)})`}
                            </span>
                          </div>

                          <div className="flex items-center gap-1.5 text-2xs sm:justify-end">
                            <span className="text-ink-muted">{t('Ενδιάμεσο κενό:', 'Free gap:')}</span>
                            {leg.status === 'overlap' ? (
                              <span className="font-bold tabular-nums text-rose-700 dark:text-rose-400">
                                {t(
                                  `Επικάλυψη ${formatCompactMinutes(leg.overlapMinutes, true)}`,
                                  `${formatCompactMinutes(leg.overlapMinutes, false)} overlap`,
                                )}
                              </span>
                            ) : leg.leaveEarlyMinutes > 0 ? (
                              <span className="font-bold text-amber-800 dark:text-amber-300">
                                {t('Χωρίς περιθώριο', 'No spare buffer')}
                              </span>
                            ) : (
                              <span
                                className={cn(
                                  'font-bold tabular-nums',
                                  leg.spareMinutes >= 20
                                    ? 'text-emerald-700 dark:text-emerald-400'
                                    : 'text-amber-700 dark:text-amber-400',
                                )}
                              >
                                {formatCompactMinutes(leg.spareMinutes, isGreek)}{' '}
                                {t('ελεύθερα', 'free')}
                              </span>
                            )}
                          </div>
                        </div>

                        {/* Contextual outfit/gear transition alert */}
                        {leg.gearChangeHint && (
                          <p
                            className={cn(
                              'flex items-center gap-1.5 text-2xs font-medium',
                              leg.gearChangeHint.tight
                                ? 'text-amber-800 dark:text-amber-300'
                                : 'text-ink-muted',
                            )}
                          >
                            <Shirt className="h-3.5 w-3.5 shrink-0 text-accent" aria-hidden />
                            {t(leg.gearChangeHint.el, leg.gearChangeHint.en)}
                          </p>
                        )}
                      </div>
                    )}
                  </div>
                </div>
              )}
            </li>
          );
        })}
      </ol>

      {/* 3. Unified Interactive Day Packing Strip */}
      {plan.combinedGear.length > 0 && (
        <div className="space-y-2 rounded-2xl border border-border/80 bg-surface-raised p-3 shadow-soft">
          <div className="flex items-center justify-between gap-2">
            <h3 className="flex items-center gap-1.5 text-xs font-bold text-ink">
              <Backpack className="h-3.5 w-3.5 text-accent" aria-hidden />
              {t('Μαζί σου για όλο το πλάνο', 'Pack for the full plan')}
            </h3>
            <span className="text-2xs font-semibold tabular-nums text-ink-muted">
              {packedCount}/{plan.combinedGear.length} {t('έτοιμα', 'packed')}
            </span>
          </div>

          <div className="flex flex-wrap gap-1.5">
            {plan.combinedGear.map((item) => {
              const checked = Boolean(packedIds[item.id]);
              return (
                <button
                  key={item.id}
                  type="button"
                  role="checkbox"
                  aria-checked={checked}
                  onClick={() => togglePacked(item.id)}
                  className={cn(
                    'tap-area inline-flex min-h-7 items-center gap-1.5 rounded-full border px-2.5 text-2xs font-semibold transition-colors',
                    checked
                      ? 'border-emerald-500/40 bg-emerald-500/15 text-emerald-800 line-through dark:text-emerald-300'
                      : 'border-border bg-surface text-ink hover:border-accent/40',
                  )}
                >
                  <span
                    className={cn(
                      'flex h-3.5 w-3.5 shrink-0 items-center justify-center rounded-full border',
                      checked
                        ? 'border-emerald-500 bg-emerald-500 text-white'
                        : 'border-border-strong bg-surface-raised',
                    )}
                    aria-hidden
                  >
                    {checked && <Check className="h-2.5 w-2.5" />}
                  </span>
                  {t(item.el, item.en)}
                </button>
              );
            })}
          </div>
        </div>
      )}

      {/* 4. Bottom Actions: Export full plan to Calendar + Add another stop */}
      <div className="flex flex-wrap items-center gap-2">
        <button
          type="button"
          onClick={handleExportIcs}
          className="tap-area inline-flex min-h-9 flex-1 items-center justify-center gap-1.5 rounded-full bg-accent px-3.5 text-xs font-bold text-accent-fg shadow-soft transition-colors hover:bg-accent-strong"
        >
          <CalendarPlus className="h-3.5 w-3.5" aria-hidden />
          {t('Αποθήκευση πλάνου (.ics)', 'Export day plan (.ics)')}
        </button>

        {events.length < MAX_COMPARE_EVENTS && (
          <button
            type="button"
            onClick={onRequestAdd}
            className="tap-area inline-flex min-h-9 items-center justify-center gap-1 rounded-full border border-border bg-surface-raised px-3 text-xs font-bold text-ink transition-colors hover:bg-surface"
          >
            <Plus className="h-3.5 w-3.5 text-accent" aria-hidden />
            {t('Στάση', 'Stop')}
          </button>
        )}
      </div>
    </div>
  );
}
