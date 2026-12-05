import { Plus, X } from 'lucide-react';
import { useMemo } from 'react';
import { HomeWeatherBadge } from './HomeWeatherBadge';
import { ConditionsCoverThemeToggle } from '../conditions/ConditionsCoverThemeToggle';
import { useForecast, useMyLocation, useTravelTime } from '../../hooks/useConditions';
import { useLanguage } from '../../lib/i18n';
import { getEventDateRange } from '../../lib/eventCalendarExport';
import {
  buildHomeEventCompare,
  forecastForCompareSlot,
  HOME_COMPARE_ORIGIN,
  MAX_PINNED_HERO_EVENTS,
  type CompareRow,
} from '../../lib/homeEventCompare';
import { cn } from '../../lib/utils';
import { useStore } from '../../store';
import type { Event } from '../../types';

export interface HomeHeroCompareProps {
  pinned: Event[];
  addMode: boolean;
  onBeginAdd: () => void;
  onRemove: (event: Event) => void;
  onOpen: (event: Event) => void;
}

function coordsOf(event: Event | undefined): { lat: number; lng: number } | null {
  if (!event || typeof event.lat !== 'number' || typeof event.lng !== 'number') return null;
  return { lat: event.lat, lng: event.lng };
}

export function HomeHeroCompareActions({
  compare,
  weatherSize = 'sm',
  weatherClassName,
  showCoverTheme = false,
}: {
  compare?: HomeHeroCompareProps | null;
  weatherSize?: 'sm' | 'md';
  weatherClassName?: string;
  showCoverTheme?: boolean;
}) {
  const { t } = useLanguage();
  const canAdd = Boolean(compare && compare.pinned.length >= 1 && compare.pinned.length < MAX_PINNED_HERO_EVENTS);
  const showAdd = Boolean(compare && (canAdd || compare.addMode));

  return (
    <div className="flex items-center gap-1.5 shrink-0">
      {showCoverTheme ? <ConditionsCoverThemeToggle /> : null}
      {showAdd && compare ? (
        <button
          type="button"
          data-home-compare-add=""
          aria-pressed={compare.addMode}
          aria-label={t('Πρόσθεσε εκδήλωση για σύγκριση', 'Add an event to compare')}
          title={t('Πρόσθεσε εκδήλωση για σύγκριση', 'Add an event to compare')}
          onClick={compare.onBeginAdd}
          className={cn(
            'tap-area inline-flex h-11 w-11 items-center justify-center rounded-full border border-white/25 bg-white/15 text-white shadow-round backdrop-blur-sm transition-transform hover:scale-105 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white/70',
            compare.addMode && 'bg-white/30 ring-2 ring-white/70',
          )}
        >
          <Plus className="h-4 w-4" aria-hidden />
        </button>
      ) : null}
      <HomeWeatherBadge size={weatherSize} className={weatherClassName} />
    </div>
  );
}

export function HomeHeroAddCompareButton({
  compare,
  showCoverTheme = false,
}: {
  compare?: HomeHeroCompareProps | null;
  showCoverTheme?: boolean;
}) {
  const { t } = useLanguage();
  const canAdd = Boolean(compare && compare.pinned.length >= 1 && compare.pinned.length < MAX_PINNED_HERO_EVENTS);
  if (!showCoverTheme && !canAdd && !compare?.addMode) return null;
  return (
    <div className="flex items-center gap-1.5 shrink-0">
      {showCoverTheme ? <ConditionsCoverThemeToggle /> : null}
      {compare && (canAdd || compare.addMode) ? (
        <button
          type="button"
          data-home-compare-add=""
          aria-pressed={compare.addMode}
          aria-label={t('Πρόσθεσε εκδήλωση για σύγκριση', 'Add an event to compare')}
          title={t('Πρόσθεσε εκδήλωση για σύγκριση', 'Add an event to compare')}
          onClick={compare.onBeginAdd}
          className={cn(
            'tap-area inline-flex h-11 w-11 items-center justify-center rounded-full border border-white/25 bg-white/15 text-white shadow-round backdrop-blur-sm transition-transform hover:scale-105 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white/70',
            compare.addMode && 'bg-white/30 ring-2 ring-white/70',
          )}
        >
          <Plus className="h-4 w-4" aria-hidden />
        </button>
      ) : null}
    </div>
  );
}

function CompareRowView({ row, columns }: { row: CompareRow; columns: number }) {
  const { t } = useLanguage();
  return (
    <>
      <div className="border-t border-border/70 px-2 py-1.5 text-2xs font-semibold leading-snug text-ink-muted">
        {t(row.labelEl, row.labelEn)}
      </div>
      {row.cells.map((cell, index) => {
        const better = row.betterIndexes.includes(index);
        return (
          <div
            key={`${row.id}-${index}`}
            data-compare-cell={row.id}
            data-better={better ? '1' : '0'}
            className={cn(
              'border-t border-border/70 px-1.5 py-1.5 text-2xs font-medium leading-snug text-ink',
              better && 'bg-accent-soft/80 font-semibold',
              index === columns - 1 && 'pr-2',
            )}
          >
            {t(cell.el, cell.en)}
          </div>
        );
      })}
    </>
  );
}

export function HomeEventCompareStrip({ compare }: { compare: HomeHeroCompareProps }) {
  const { t, language } = useLanguage();
  const groups = useStore((s) => s.groups);
  const location = useMyLocation();
  const originFromUser = location.status === 'on' && Boolean(location.position);
  const origin = location.position ?? HOME_COMPARE_ORIGIN;
  const events = compare.pinned.slice(0, MAX_PINNED_HERO_EVENTS);
  const e0 = events[0];
  const e1 = events[1];
  const e2 = events[2];
  const c0 = coordsOf(e0);
  const c1 = coordsOf(e1);
  const c2 = coordsOf(e2);
  const s0 = e0 ? getEventDateRange(e0)?.start ?? null : null;
  const s1 = e1 ? getEventDateRange(e1)?.start ?? null : null;
  const s2 = e2 ? getEventDateRange(e2)?.start ?? null : null;
  const { forecast: f0 } = useForecast(c0?.lat, c0?.lng);
  const { forecast: f1 } = useForecast(c1?.lat, c1?.lng);
  const { forecast: f2 } = useForecast(c2?.lat, c2?.lng);
  const { forecast: originForecast } = useForecast(origin.lat, origin.lng);
  const t0 = useTravelTime(origin, c0, s0);
  const t1 = useTravelTime(origin, c1, s1);
  const t2 = useTravelTime(origin, c2, s2);

  const pinnedKey = events.map((event) => event.id).join(',');
  const table = useMemo(
    () =>
      buildHomeEventCompare(events, {
        now: new Date(),
        origin,
        originFromUser,
        originForecast,
        groups,
        forecasts: [
          forecastForCompareSlot(e0, f0),
          forecastForCompareSlot(e1, f1),
          forecastForCompareSlot(e2, f2),
        ],
        travels: [t0, t1, t2],
      }),
    // `events` follows pinnedKey; travel/forecast objects refresh when the live readings do.
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [pinnedKey, origin.lat, origin.lng, originFromUser, originForecast, groups, f0, f1, f2, t0, t1, t2],
  );

  if (events.length < 2) return null;

  const gridTemplateColumns = `minmax(4.75rem,22%) repeat(${events.length}, minmax(0,1fr))`;

  return (
    <div
      data-home-compare=""
      className="rounded-xl border border-border/80 bg-surface-raised/88 shadow-soft backdrop-blur-md"
    >
      <p className="px-2.5 pt-2 text-2xs font-semibold text-ink-muted">
        {t('Σύγκριση εξόδων', 'Outing comparison')}
      </p>
      {!originFromUser ? (
        <p data-compare-origin="athens" className="px-2.5 pb-0.5 text-2xs font-medium text-ink-muted">
          {t('Διαδρομή από το κέντρο της Αθήνας', 'Trip times from central Athens')}
        </p>
      ) : (
        <span data-compare-origin="you" className="sr-only">
          {t('Διαδρομή από τη θέση σου', 'Trip times from your location')}
        </span>
      )}
      <div className="grid" style={{ gridTemplateColumns }}>
        <div className="px-2 py-1.5 text-2xs font-semibold text-ink-muted">
          {t('Τι να κοιτάξεις', 'What to scan')}
        </div>
        {table.columns.map((col, index) => {
          const event = events[index];
          return (
            <div key={col.eventId} className={cn('px-1.5 py-1.5', index === events.length - 1 && 'pr-2')}>
              <div className="flex items-start gap-0.5">
                <button
                  type="button"
                  data-home-compare-open={col.eventId}
                  onClick={() => event && compare.onOpen(event)}
                  className="min-w-0 flex-1 text-left"
                >
                  <span className="block truncate text-2xs font-bold leading-snug text-ink">{col.title}</span>
                  <span className="mt-0.5 block text-2xs font-medium text-ink-muted">
                    {language === 'en' ? col.whenEn : col.whenEl}
                  </span>
                  <span className="mt-0.5 block text-2xs font-semibold text-ink underline-offset-2 hover:underline">
                    {t('Πριν πας', 'Before you go')}
                  </span>
                </button>
                <button
                  type="button"
                  data-home-compare-remove={col.eventId}
                  onClick={() => event && compare.onRemove(event)}
                  aria-label={t(`Αφαίρεσε ${col.title}`, `Remove ${col.title}`)}
                  className="tap-area inline-flex h-7 w-7 shrink-0 items-center justify-center rounded-full text-ink-muted hover:bg-surface hover:text-ink"
                >
                  <X className="h-3.5 w-3.5" aria-hidden />
                </button>
              </div>
            </div>
          );
        })}
        {table.rows.map((row) => (
          <CompareRowView key={row.id} row={row} columns={events.length} />
        ))}
      </div>
    </div>
  );
}
