import { ArrowLeft, Route, Scale } from 'lucide-react';
import { useLanguage } from '../../lib/i18n';
import { cn } from '../../lib/utils';
import type { PlanBCompareContext } from '../../lib/conditions/backupPlan';
import type { Event } from '../../types';
import { DayComboPlannerPanel } from './DayComboPlannerPanel';
import { EventComparePanel } from './EventComparePanel';

interface MultiEventStudioProps {
  events: Event[];
  multiTab: 'compare' | 'combo';
  onTabChange: (tab: 'compare' | 'combo') => void;
  backLabel: string;
  onBack: () => void;
  onRemove: (eventId: string) => void;
  onFocusSingle: (eventId: string) => void;
  onOpenEvent: (eventId: string) => void;
  onRequestAdd: () => void;
  onNavigateChat?: () => void;
  planBContext?: PlanBCompareContext;
}

/**
 * Shared 2-tab multi-event studio («Σύγκριση» / «Πλάνο ημέρας») used by both
 * WeatherSheet and the per-event weather widget modal (`EventConditionsChip`).
 */
export function MultiEventStudio({
  events,
  multiTab,
  onTabChange,
  backLabel,
  onBack,
  onRemove,
  onFocusSingle,
  onOpenEvent,
  onRequestAdd,
  onNavigateChat,
  planBContext,
}: MultiEventStudioProps) {
  const { t } = useLanguage();

  return (
    <div className="space-y-3" data-multi-event-studio="">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <button
          type="button"
          onClick={onBack}
          className="tap-area inline-flex min-h-7 items-center gap-1.5 rounded-full border border-border bg-surface px-2.5 text-2xs font-semibold text-ink transition-colors hover:bg-surface-raised"
        >
          <ArrowLeft className="h-3 w-3" aria-hidden />
          {backLabel}
        </button>

        {/* Crisp minimalist 2-tab switcher: Σύγκριση vs Πλάνο ημέρας */}
        <div
          role="tablist"
          aria-label={t('Τρόπος προβολής εκδηλώσεων', 'Multi-event view mode')}
          className="inline-flex items-center gap-0.5 rounded-xl border border-border bg-surface p-0.5"
        >
          <button
            type="button"
            role="tab"
            aria-selected={multiTab === 'compare'}
            onClick={() => onTabChange('compare')}
            className={cn(
              'tap-area inline-flex min-h-7 items-center gap-1 rounded-lg px-2.5 text-2xs font-semibold transition-colors',
              multiTab === 'compare'
                ? 'bg-surface-raised text-ink shadow-soft'
                : 'text-ink-muted hover:text-ink',
            )}
          >
            <Scale className="h-3 w-3" aria-hidden />
            {t('Σύγκριση', 'Compare')}
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={multiTab === 'combo'}
            onClick={() => onTabChange('combo')}
            className={cn(
              'tap-area inline-flex min-h-7 items-center gap-1 rounded-lg px-2.5 text-2xs font-semibold transition-colors',
              multiTab === 'combo'
                ? 'bg-surface-raised text-ink shadow-soft'
                : 'text-ink-muted hover:text-ink',
            )}
          >
            <Route className="h-3 w-3" aria-hidden />
            {t('Πλάνο ημέρας', 'Day Plan')}
          </button>
        </div>
      </div>

      {multiTab === 'combo' ? (
        <DayComboPlannerPanel
          events={events}
          onRemove={onRemove}
          onFocusSingle={onFocusSingle}
          onOpenEvent={onOpenEvent}
          onRequestAdd={onRequestAdd}
          onSwitchToCompare={() => onTabChange('compare')}
        />
      ) : (
        <EventComparePanel
          events={events}
          onRemove={onRemove}
          onFocusSingle={onFocusSingle}
          onOpenEvent={onOpenEvent}
          onRequestAdd={onRequestAdd}
          onSwitchToCombo={() => onTabChange('combo')}
          onNavigateChat={onNavigateChat}
          planBContext={planBContext}
        />
      )}
    </div>
  );
}
