import { useEffect, useId, useMemo, useRef, useState } from 'react';
import { Calendar, Clock, MapPin, Plus, Route, Scale, Search, X } from 'lucide-react';
import { EventCoverImg } from '../common/EventCoverImg';
import { useLanguage } from '../../lib/i18n';
import { cn } from '../../lib/utils';
import { formatPlanWhen } from '../../lib/dateLocale';
import { isLiveCatalogEvent } from '../../lib/eventDisplay';
import { eventsOverlap } from '../../lib/conditions/compare';
import {
  buildComparePickerSuggestions,
  type ComparePickerSuggestions,
} from '../../lib/conditions/compareSuggestions';
import { formatCompactMinutes, type CombinableEventCandidate } from '../../lib/conditions/comboPlanner';
import type { Event } from '../../types';

interface CompareEventSearchBoxProps {
  searchableEvents: Event[];
  selectedEvents: Event[];
  isAddMode: boolean;
  canAddMore: boolean;
  hasPhotoBackdrop?: boolean;
  query: string;
  onQueryChange: (next: string) => void;
  dropdownOpen: boolean;
  onDropdownOpenChange: (open: boolean) => void;
  addingForCompare: boolean;
  onStartAdding: () => void;
  onCancelAdding: () => void;
  onPickEvent: (ev: Event, preferredTab?: 'compare' | 'combo') => void;
  inputRef?: React.RefObject<HTMLInputElement | null>;
}

/**
 * Shared accessible combobox & smart suggestions dropdown used by both
 * WeatherSheet and the per-event weather widget modal (`EventConditionsChip`).
 * Surfaces same-slot overlapping events for comparison, same-day combinable stops,
 * and instant live search across all in-person Athens events.
 */
export function CompareEventSearchBox({
  searchableEvents,
  selectedEvents,
  isAddMode,
  canAddMore,
  hasPhotoBackdrop = false,
  query,
  onQueryChange,
  dropdownOpen,
  onDropdownOpenChange,
  addingForCompare,
  onStartAdding,
  onCancelAdding,
  onPickEvent,
  inputRef: externalInputRef,
}: CompareEventSearchBoxProps) {
  const { t, language } = useLanguage();
  const isGreek = language === 'el';
  const listboxId = useId();
  const searchBoxRef = useRef<HTMLDivElement>(null);
  const internalInputRef = useRef<HTMLInputElement>(null);
  const inputRef = externalInputRef ?? internalInputRef;
  const [highlightedIdx, setHighlightedIdx] = useState(0);

  useEffect(() => {
    if (addingForCompare) {
      inputRef.current?.focus();
    }
  }, [addingForCompare, inputRef]);

  useEffect(() => {
    const onPointerDown = (e: MouseEvent) => {
      if (searchBoxRef.current && !searchBoxRef.current.contains(e.target as Node)) {
        onDropdownOpenChange(false);
        if (addingForCompare) {
          onCancelAdding();
        }
      }
    };
    document.addEventListener('mousedown', onPointerDown);
    return () => document.removeEventListener('mousedown', onPointerDown);
  }, [addingForCompare, onCancelAdding, onDropdownOpenChange]);

  const selectedIdSet = useMemo(() => new Set(selectedEvents.map((e) => e.id)), [selectedEvents]);

  const suggestions: ComparePickerSuggestions = useMemo(
    () =>
      buildComparePickerSuggestions({
        searchableEvents,
        selectedEvents,
        query,
        isAddMode,
      }),
    [searchableEvents, selectedEvents, query, isAddMode],
  );

  const onSearchKeyDown: React.KeyboardEventHandler<HTMLInputElement> = (e) => {
    const flat = suggestions.flatOptions;
    if (!dropdownOpen && (e.key === 'ArrowDown' || e.key === 'ArrowUp')) {
      onDropdownOpenChange(true);
      return;
    }
    if (e.key === 'ArrowDown') {
      e.preventDefault();
      setHighlightedIdx((prev) => (flat.length ? (prev + 1) % flat.length : 0));
    } else if (e.key === 'ArrowUp') {
      e.preventDefault();
      setHighlightedIdx((prev) => (flat.length ? (prev - 1 + flat.length) % flat.length : 0));
    } else if (e.key === 'Enter' && dropdownOpen && flat[highlightedIdx]) {
      e.preventDefault();
      onPickEvent(flat[highlightedIdx]);
      setHighlightedIdx(0);
    } else if (e.key === 'Escape' && dropdownOpen) {
      e.preventDefault();
      e.stopPropagation();
      e.nativeEvent.stopPropagation();
      onDropdownOpenChange(false);
      if (addingForCompare) onCancelAdding();
    }
  };

  const renderOption = (
    ev: Event,
    idx: number,
    opts?: {
      overlapBadge?: boolean;
      combinableMeta?: CombinableEventCandidate;
      preferredTab?: 'compare' | 'combo';
    },
  ) => {
    const active = idx === highlightedIdx;
    const cancelled = !isLiveCatalogEvent(ev);
    const exactOverlap = opts?.overlapBadge && selectedEvents[0] ? eventsOverlap(selectedEvents[0], ev) : false;
    const combo = opts?.combinableMeta;
    return (
      <button
        key={ev.id}
        type="button"
        role="option"
        aria-selected={selectedIdSet.has(ev.id)}
        onMouseEnter={() => setHighlightedIdx(idx)}
        onClick={() => {
          onPickEvent(ev, opts?.preferredTab);
          setHighlightedIdx(0);
        }}
        className={cn(
          'flex w-full items-center gap-2.5 rounded-xl px-2 py-2 text-left transition-colors',
          active ? 'bg-accent-soft/60 text-ink' : 'text-ink hover:bg-surface',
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
          <div className="flex items-center gap-1.5">
            <p className="truncate text-xs font-bold text-ink">{ev.title}</p>
            {exactOverlap && (
              <span className="inline-flex shrink-0 items-center gap-0.5 rounded-full bg-amber-500/15 px-1.5 py-0.5 text-2xs font-bold text-amber-800 dark:text-amber-300">
                <Clock className="h-2.5 w-2.5" aria-hidden />
                {t('Ίδια ώρα', 'Overlap')}
              </span>
            )}
            {combo && (
              <span className="inline-flex shrink-0 items-center gap-0.5 rounded-full bg-emerald-500/15 px-1.5 py-0.5 text-2xs font-bold tabular-nums text-emerald-800 dark:text-emerald-300">
                {combo.direction === 'after'
                  ? `+${formatCompactMinutes(combo.gapMinutes, isGreek)}`
                  : `${formatCompactMinutes(combo.gapMinutes, isGreek)} ${t('πριν', 'before')}`}
                {combo.approxTravelMinutes !== null && ` · ~${combo.approxTravelMinutes}′`}
              </span>
            )}
          </div>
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
        {isAddMode && (
          <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-accent-soft text-accent-strong">
            <Plus className="h-3.5 w-3.5" aria-hidden />
          </span>
        )}
      </button>
    );
  };

  return (
    <div ref={searchBoxRef} className="relative z-20 flex items-center gap-2">
      <div
        className={cn(
          'flex min-w-0 flex-1 items-center gap-2 rounded-xl border px-3 py-1.5 transition-colors focus-within:border-accent',
          hasPhotoBackdrop
            ? 'border-white/30 bg-surface-raised/90 shadow-soft backdrop-blur-md'
            : 'border-border bg-surface',
        )}
      >
        <Search className="h-4 w-4 shrink-0 text-ink-muted" aria-hidden />
        <input
          ref={inputRef}
          type="text"
          role="combobox"
          aria-expanded={dropdownOpen}
          aria-controls={listboxId}
          aria-autocomplete="list"
          aria-label={
            isAddMode
              ? t('Προσθήκη εκδήλωσης για σύγκριση ή συνδυασμό', 'Add an event to compare or combine')
              : t('Αναζήτηση εκδήλωσης για συνθήκες', 'Search an event for conditions')
          }
          value={query}
          onFocus={() => onDropdownOpenChange(true)}
          onChange={(e) => {
            onQueryChange(e.target.value);
            onDropdownOpenChange(true);
            setHighlightedIdx(0);
          }}
          onKeyDown={onSearchKeyDown}
          placeholder={
            isAddMode
              ? t('Πρόσθεσε εκδήλωση για σύγκριση ή πλάνο…', 'Add an event to compare or plan…')
              : t('Βρες εκδήλωση (π.χ. Yoga, Jazz, Πάρνηθα)…', 'Find an event (e.g. Yoga, Jazz, Hike)…')
          }
          className="min-h-8 w-full bg-transparent text-xs font-medium text-ink placeholder:text-ink-muted focus:outline-none"
        />
        {(query || addingForCompare) && (
          <button
            type="button"
            onClick={() => {
              if (addingForCompare) {
                onCancelAdding();
              } else {
                onQueryChange('');
              }
            }}
            aria-label={t('Καθαρισμός αναζήτησης', 'Clear search')}
            className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full text-ink-muted hover:bg-surface-raised hover:text-ink"
          >
            <X className="h-3.5 w-3.5" aria-hidden />
          </button>
        )}
      </div>

      {selectedEvents.length >= 1 && canAddMore && !addingForCompare && (
        <button
          type="button"
          onClick={onStartAdding}
          data-compare-add-btn=""
          aria-label={t('Προσθήκη εκδήλωσης για σύγκριση ή συνδυασμό', 'Add event to compare or combine')}
          title={t('Πρόσθεσε εκδήλωση για σύγκριση ή πλάνο ημέρας', 'Add an event to compare or plan your day')}
          className={cn(
            'tap-area inline-flex min-h-11 shrink-0 items-center gap-1 rounded-xl border px-3 text-xs font-bold transition-colors',
            hasPhotoBackdrop
              ? 'border-white/30 bg-surface-raised/90 text-ink shadow-soft backdrop-blur-md hover:bg-surface-raised'
              : 'border-accent/40 bg-accent-soft/60 text-accent-strong hover:bg-accent-soft',
          )}
        >
          <Plus className="h-4 w-4 text-accent" aria-hidden />
          <span className="hidden sm:inline">{t('Προσθήκη', 'Add')}</span>
        </button>
      )}

      {dropdownOpen && (
        <div
          id={listboxId}
          role="listbox"
          aria-label={t('Προτεινόμενες εκδηλώσεις', 'Suggested events')}
          className="absolute inset-x-0 top-full z-30 mt-1.5 max-h-72 overflow-y-auto rounded-2xl border border-border bg-surface-raised p-1.5 shadow-soft-lg"
        >
          {suggestions.sameSlot.length > 0 && (
            <div className="mb-1">
              <p className="flex items-center gap-1.5 px-2 py-1 text-2xs font-bold uppercase tracking-wide text-amber-700 dark:text-amber-400">
                <Scale className="h-3 w-3" aria-hidden />
                {t('Συμπίπτουν ίδια μέρα / ώρα', 'Same day & time slot')}
              </p>
              {suggestions.sameSlot.map((ev, i) =>
                renderOption(ev, i, { overlapBadge: true, preferredTab: 'compare' }),
              )}
            </div>
          )}

          {suggestions.combinable.length > 0 && (
            <div className="mb-1">
              <p
                className={cn(
                  'flex items-center gap-1.5 px-2 py-1 text-2xs font-bold uppercase tracking-wide text-emerald-700 dark:text-emerald-400',
                  suggestions.sameSlot.length > 0 && 'border-t border-border/70 pt-2',
                )}
              >
                <Route className="h-3 w-3" aria-hidden />
                {t('Συνδυάζονται την ίδια μέρα', 'Combinable same day')}
              </p>
              {suggestions.combinable.map((c, i) =>
                renderOption(c.event, suggestions.sameSlot.length + i, {
                  combinableMeta: c,
                  preferredTab: 'combo',
                }),
              )}
            </div>
          )}

          {suggestions.others.length > 0 ? (
            <div>
              {(suggestions.sameSlot.length > 0 || suggestions.combinable.length > 0) && (
                <p className="border-t border-border/70 px-2 pb-1 pt-2 text-2xs font-bold uppercase tracking-wide text-ink-muted">
                  {t('Άλλες εκδηλώσεις', 'Other events')}
                </p>
              )}
              {suggestions.others.map((ev, i) =>
                renderOption(
                  ev,
                  suggestions.sameSlot.length + suggestions.combinable.length + i,
                ),
              )}
            </div>
          ) : suggestions.sameSlot.length === 0 && suggestions.combinable.length === 0 ? (
            <p className="px-3 py-3 text-center text-xs font-medium text-ink-muted">
              {t('Δεν βρέθηκε αντίστοιχη εκδήλωση.', 'No matching event found.')}
            </p>
          ) : null}
        </div>
      )}
    </div>
  );
}
