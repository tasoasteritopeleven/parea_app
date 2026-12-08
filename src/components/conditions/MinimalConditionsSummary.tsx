import { useMemo } from 'react';
import {
  ChevronRight,
  Compass,
  Euro,
  LocateFixed,
  RefreshCw,
  Users,
} from 'lucide-react';
import type { Event } from '../../types';
import { useStore } from '../../store';
import { useLanguage } from '../../lib/i18n';
import { cn } from '../../lib/utils';
import { getEventDateRange } from '../../lib/eventCalendarExport';
import { isLiveCatalogEvent } from '../../lib/eventDisplay';
import { parseDurationHours } from '../../lib/miniOutings';
import { buildAdvice, isWet, type ConditionLevel } from '../../lib/conditions/advice';
import { eventAttendance } from '../../lib/conditions/attendance';
import {
  detectPlanBTrigger,
  findBackupEvents,
  type BackupEventSuggestion,
  type PlanBTrigger,
} from '../../lib/conditions/backupPlan';
import { eventSetting } from '../../lib/conditions/setting';
import { compareTransportModes } from '../../lib/conditions/transport';
import { estimateOutingCost, formatEuroRange } from '../../lib/conditions/outingCost';
import {
  forecastAt,
  WEATHER_LABEL,
  weatherKind,
  worstHourBetween,
} from '../../lib/conditions/weather';
import { useForecast, useMyLocation, useTravelTime } from '../../hooks/useConditions';
import { WeatherIcon } from './WeatherIcon';

const LEVEL_DOT: Record<ConditionLevel, string> = {
  good: 'bg-emerald-500',
  watch: 'bg-amber-500',
  risk: 'bg-rose-500',
};

interface MinimalConditionsSummaryProps {
  event: Event;
  headerLeft?: React.ReactNode;
  footer?: React.ReactNode;
  bare?: boolean;
  className?: string;
  onExpandFull: () => void;
  onCompareBackups?: (
    backups: BackupEventSuggestion[],
    trigger: PlanBTrigger,
    rainChance?: number | null,
  ) => void;
}

export function MinimalConditionsSummary({
  event,
  headerLeft,
  footer,
  bare = false,
  className,
  onExpandFull,
  onCompareBackups,
}: MinimalConditionsSummaryProps) {
  const { t, language } = useLanguage();
  const isGreek = language === 'el';
  const me = useStore((s) => s.currentUser);
  const users = useStore((s) => s.users);
  const groups = useStore((s) => s.groups);
  const events = useStore((s) => s.events);

  const setting = eventSetting(event);
  const range = getEventDateRange(event);
  const start = range?.start ?? null;
  const end =
    range?.end ??
    (start ? new Date(start.getTime() + parseDurationHours(event.duration) * 3_600_000) : null);
  const coords =
    typeof event.lat === 'number' && typeof event.lng === 'number'
      ? { lat: event.lat, lng: event.lng }
      : null;

  const { forecast, status } = useForecast(coords?.lat, coords?.lng);
  const location = useMyLocation();
  const travel = useTravelTime(location.position, coords, start);
  const { forecast: originForecast } = useForecast(
    location.position?.lat,
    location.position?.lng,
  );

  const hour = start && end ? worstHourBetween(forecast, start, end) : null;
  const originHour =
    travel && start
      ? forecastAt(originForecast, new Date(start.getTime() - travel.minutes * 60_000))
      : null;

  const cancelled = !isLiveCatalogEvent(event);
  const attendance = eventAttendance(event, groups);
  const advice = start
    ? buildAdvice({ setting, hour, start, end, travel, originHour })
    : null;

  const transportSummary = useMemo(
    () =>
      compareTransportModes({
        event,
        origin: location.position,
        travel,
        start,
        wet: isWet(originHour) || isWet(hour),
      }),
    [event, location.position, travel, start, originHour, hour],
  );

  const cost = useMemo(
    () =>
      estimateOutingCost({
        event,
        travel,
        origin: location.position,
        start,
        groups,
        users,
        selfUserId: me?.id ?? null,
      }),
    [event, travel, location.position, start, groups, users, me?.id],
  );

  const planBTrigger = detectPlanBTrigger({
    event,
    setting,
    hour,
    weatherRisk: advice?.weatherRisk,
  });

  const backups = useMemo(() => {
    if (!planBTrigger) return [];
    return findBackupEvents({
      anchor: event,
      allEvents: events,
      groups,
      origin: location.position,
      limit: 3,
    });
  }, [planBTrigger, event, events, groups, location.position]);

  const level: ConditionLevel = cancelled ? 'risk' : advice?.level ?? 'good';
  const verdictText = cancelled
    ? t('Η εκδήλωση ακυρώθηκε', 'Event cancelled')
    : level === 'good'
      ? t('Πολύ καλές συνθήκες', 'Great conditions')
      : level === 'watch'
        ? t('Χρειάζεται λίγη προσοχή', 'Keep an eye on conditions')
        : t('Ρίσκο καιρού — δες εναλλακτική', 'Weather risk — check Plan B');

  const topTip = advice?.tips[0];
  const weatherK = hour ? weatherKind(hour.code) : null;
  const recommendedOption = transportSummary.options.find((o) => o.recommended) ?? transportSummary.options[0];
  const totalCostText = formatEuroRange(cost.totalMin, cost.totalMax, isGreek);

  return (
    <div
      className={cn(
        bare
          ? 'space-y-3'
          : 'rounded-2xl border border-border/80 bg-surface-raised p-4 shadow-soft space-y-3.5',
        className,
      )}
      data-conditions-minimal=""
    >
      {headerLeft ? <div>{headerLeft}</div> : null}

      {/* 1. Single Verdict Row + Expand Details action */}
      <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-border/70 bg-surface-raised/95 px-3.5 py-2.5 shadow-soft backdrop-blur-md">
        <div className="min-w-0">
          <div className="flex items-center gap-2">
            <span className={cn('h-2.5 w-2.5 shrink-0 rounded-full', LEVEL_DOT[level])} aria-hidden />
            <p className="text-sm font-semibold text-ink">{verdictText}</p>
          </div>
          {topTip && (
            <p className="mt-0.5 text-xs text-ink-muted pl-4.5">
              {isGreek ? topTip.el : topTip.en}
            </p>
          )}
        </div>

        <button
          type="button"
          onClick={(e) => {
            e.stopPropagation();
            onExpandFull();
          }}
          className="inline-flex min-h-8 items-center gap-1 rounded-xl border border-border bg-surface px-2.5 text-xs font-semibold text-ink hover:bg-ink/[0.04] transition-colors"
        >
          {t('Αναλυτικά', 'Detailed view')}
          <ChevronRight className="h-3.5 w-3.5 text-ink-muted" aria-hidden />
        </button>
      </div>

      {/* 2. Three Balanced Core Metric Tiles */}
      <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-3">
        {/* Weather */}
        <div className="rounded-xl border border-border/70 bg-surface-raised/95 p-3 space-y-1 shadow-soft backdrop-blur-md">
          <p className="text-xs font-semibold text-ink-muted">{t('Καιρός', 'Weather')}</p>
          {setting === 'online' ? (
            <p className="text-sm font-semibold text-ink">{t('Διαδικτυακά', 'Online')}</p>
          ) : hour && weatherK ? (
            <div className="flex items-center gap-2">
              <WeatherIcon kind={weatherK} className="h-4 w-4 text-accent shrink-0" />
              <div className="min-w-0">
                <p className="text-sm font-semibold text-ink tabular-nums">
                  {hour.tempC}°C · {isGreek ? WEATHER_LABEL[weatherK].el : WEATHER_LABEL[weatherK].en}
                </p>
                <p className="text-xs text-ink-muted tabular-nums">
                  {t(`Βροχή ${hour.rainChance}%`, `Rain ${hour.rainChance}%`)}
                </p>
              </div>
            </div>
          ) : (
            <p className="text-xs font-medium text-ink-muted">
              {status === 'loading'
                ? t('Φόρτωση πρόγνωσης…', 'Loading forecast…')
                : t('Διαθέσιμη 16 μέρες πριν', 'Available 16 days out')}
            </p>
          )}
        </div>

        {/* Access & Parking */}
        <div className="rounded-xl border border-border/70 bg-surface-raised/95 p-3 space-y-1 shadow-soft backdrop-blur-md">
          <div className="flex items-center justify-between gap-1">
            <p className="text-xs font-semibold text-ink-muted">{t('Πρόσβαση', 'Getting there')}</p>
            {coords && !location.position && (
              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  location.enable();
                }}
                className="inline-flex items-center gap-1 text-xs font-semibold text-accent-strong hover:underline"
              >
                <LocateFixed className="h-3 w-3" aria-hidden />
                {t('Από μένα', 'From me')}
              </button>
            )}
          </div>
          <div className="flex items-start gap-2">
            <Compass className="h-4 w-4 text-ink-muted mt-0.5 shrink-0" aria-hidden />
            <div className="min-w-0">
              <p className="text-sm font-semibold text-ink truncate">
                {recommendedOption
                  ? `~${recommendedOption.minutes}′ · ${isGreek ? transportSummary.parking.labelEl : transportSummary.parking.labelEn}`
                  : isGreek
                    ? transportSummary.parking.labelEl
                    : transportSummary.parking.labelEn}
              </p>
              <p className="text-xs text-ink-muted truncate">
                {isGreek ? transportSummary.verdictEl : transportSummary.verdictEn}
              </p>
            </div>
          </div>
        </div>

        {/* Real Total Cost + Attendance */}
        <div className="rounded-xl border border-border/70 bg-surface-raised/95 p-3 space-y-1 shadow-soft backdrop-blur-md">
          <p className="text-xs font-semibold text-ink-muted">{t('Εκτίμηση εξόδου', 'Total outing')}</p>
          <div className="flex items-start gap-2">
            <Euro className="h-4 w-4 text-ink-muted mt-0.5 shrink-0" aria-hidden />
            <div className="min-w-0">
              <p className="text-sm font-semibold text-ink tabular-nums">{totalCostText}</p>
              <p className="inline-flex items-center gap-1 text-xs text-ink-muted tabular-nums">
                <Users className="h-3 w-3 shrink-0" aria-hidden />
                {attendance.going > 0
                  ? t(`${attendance.going} πάνε`, `${attendance.going} going`)
                  : attendance.seatsLeft !== null
                    ? t(`${attendance.seatsLeft} θέσεις`, `${attendance.seatsLeft} spots`)
                    : t('Ανοιχτό', 'Open')}
              </p>
            </div>
          </div>
        </div>
      </div>

      {/* 3. Contextual Plan B only when risk/cancelled is detected */}
      {planBTrigger && backups.length > 0 && (
        <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-amber-500/30 bg-amber-500/10 px-3.5 py-2.5">
          <div className="min-w-0">
            <p className="text-xs font-semibold text-ink">
              {t('Εναλλακτική πρόταση (Plan B)', 'Backup option (Plan B)')}: {backups[0].event.title}
            </p>
            <p className="text-xs text-ink-muted truncate">
              {isGreek ? backups[0].reasonEl : backups[0].reasonEn}
            </p>
          </div>
          {onCompareBackups && (
            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                onCompareBackups(backups, planBTrigger, hour?.rainChance ?? null);
              }}
              className="inline-flex min-h-8 items-center gap-1.5 rounded-lg bg-surface-raised px-2.5 text-xs font-semibold text-ink border border-border hover:bg-surface"
            >
              <RefreshCw className="h-3 w-3" aria-hidden />
              {t('Σύγκριση', 'Compare')}
            </button>
          )}
        </div>
      )}

      {footer ? <div>{footer}</div> : null}
    </div>
  );
}
