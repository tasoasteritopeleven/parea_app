import { useEffect, useMemo, useState } from 'react';
import { Check, Wallet } from 'lucide-react';
import { useLanguage } from '../../lib/i18n';
import { cn } from '../../lib/utils';
import { CARPOOL_UPDATED_EVENT } from '../../lib/conditions/carpool';
import {
  estimateOutingCost,
  formatEuroRange,
  type ResolvedCommuteMode,
  type TransportCostBasis,
} from '../../lib/conditions/outingCost';
import type { TravelEstimate } from '../../lib/conditions/traffic';
import type { Event, Group, User } from '../../types';

const MODE_LABELS: Record<ResolvedCommuteMode, { el: string; en: string }> = {
  transit: { el: 'ΜΜΜ', en: 'Transit' },
  walk: { el: 'Περπάτημα', en: 'Walk' },
  drive: { el: 'Αυτοκίνητο', en: 'Car' },
  carpool: { el: 'Carpool', en: 'Carpool' },
};

interface OutingCostCardProps {
  event: Event;
  origin: { lat: number; lng: number } | null;
  travel: TravelEstimate | null;
  start: Date | null;
  groups: Group[];
  users: User[];
  selfUserId: string | null;
}

/**
 * Minimalist realistic outing spend breakdown card inside Extended «Πριν πας»:
 * combines ticket, round-trip commute (transit/walk/car+parking/carpool),
 * and realistic venue coffee/food/drink estimates in clean hairline rows.
 */
export function OutingCostCard({
  event,
  origin,
  travel,
  start,
  groups,
  users,
  selfUserId,
}: OutingCostCardProps) {
  const { t, language } = useLanguage();
  const isGreek = language === 'el';

  const [modeOverride, setModeOverride] = useState<TransportCostBasis>('auto');
  const [includeExtras, setIncludeExtras] = useState(true);
  const [carpoolRev, setCarpoolRev] = useState(0);

  useEffect(() => {
    setModeOverride('auto');
    setIncludeExtras(true);
  }, [event.id]);

  useEffect(() => {
    const onCarpool = () => setCarpoolRev((n) => n + 1);
    window.addEventListener(CARPOOL_UPDATED_EVENT, onCarpool);
    return () => window.removeEventListener(CARPOOL_UPDATED_EVENT, onCarpool);
  }, []);

  const cost = useMemo(() => {
    void carpoolRev;
    return estimateOutingCost({
      event,
      travel,
      origin,
      start,
      groups,
      users,
      selfUserId,
      modeOverride,
      includeOptionalVenueSpend: includeExtras,
    });
  }, [event, travel, origin, start, groups, users, selfUserId, modeOverride, includeExtras, carpoolRev]);

  const showVenueToggle = !(cost.venueSpend.included && cost.venueSpend.max === 0);

  return (
    <section
      className="space-y-3 rounded-2xl border border-border/80 bg-surface-raised/88 p-3.5 shadow-soft backdrop-blur-md"
      aria-label={t('Πραγματικό κόστος εξόδου', 'Realistic outing cost')}
      data-outing-cost-card=""
    >
      {/* Header + Bold Estimated Total */}
      <div className="flex items-baseline justify-between gap-2">
        <h3 className="flex items-center gap-1.5 text-xs font-semibold text-ink-muted">
          <Wallet className="h-3.5 w-3.5 text-accent" aria-hidden />
          {t('Πραγματικό κόστος εξόδου', 'Realistic outing cost')}
        </h3>
        <div className="flex items-baseline gap-1 tabular-nums">
          <span className="text-base font-extrabold tracking-tight text-ink" data-outing-cost-total="">
            {formatEuroRange(cost.totalMin, cost.totalMax, isGreek)}
          </span>
          <span className="text-2xs font-medium text-ink-muted">
            {t('/ άτομο', '/ person')}
          </span>
        </div>
      </div>

      {/* Commute cost basis segmented selector */}
      {cost.availableCommuteModes.length > 1 && (
        <div
          role="radiogroup"
          aria-label={t('Τρόπος μετακίνησης για υπολογισμό κόστους', 'Commute mode for cost estimate')}
          className="flex gap-1 rounded-xl border border-border/75 bg-surface p-1"
        >
          {cost.availableCommuteModes.map((m) => {
            const active = cost.commuteMode === m;
            return (
              <button
                key={m}
                type="button"
                role="radio"
                aria-checked={active}
                onClick={() => setModeOverride(m)}
                data-cost-mode={m}
                className={cn(
                  'tap-area flex min-h-8 flex-1 items-center justify-center rounded-lg px-2 text-2xs font-semibold transition-colors',
                  active
                    ? 'bg-surface-raised text-ink shadow-soft'
                    : 'text-ink-muted hover:text-ink',
                )}
              >
                {t(MODE_LABELS[m].el, MODE_LABELS[m].en)}
              </button>
            );
          })}
        </div>
      )}

      {/* Clean hairline-divided breakdown (Ticket · Round-trip Commute · Venue extras) */}
      <dl className="divide-y divide-border/70 border-t border-border/70">
        {cost.items.map((item) => {
          const isIncludedZero = Boolean(item.included && item.max === 0);
          return (
            <div key={item.id} className="flex items-center justify-between gap-3 py-2 first:pt-2.5 last:pb-0">
              <dt className="min-w-0 flex-1">
                <span className="block text-xs font-semibold text-ink">
                  {t(item.labelEl, item.labelEn)}
                </span>
                <span className="block truncate text-2xs font-medium text-ink-muted">
                  {t(item.detailEl, item.detailEn)}
                </span>
              </dt>
              <dd
                className={cn(
                  'shrink-0 text-xs font-bold tabular-nums',
                  isIncludedZero
                    ? 'text-emerald-700 dark:text-emerald-400'
                    : item.max === 0
                      ? 'text-ink-muted'
                      : 'text-ink',
                )}
              >
                {isIncludedZero
                  ? t('Περιλαμβάνεται', 'Included')
                  : formatEuroRange(item.min, item.max, isGreek)}
              </dd>
            </div>
          );
        })}
      </dl>

      {/* Group discount note if eligible */}
      {cost.groupDiscountPercent && cost.groupDiscountMinSize && cost.groupDiscountTicketEur !== null && (
        <p className="border-t border-border/70 pt-2 text-2xs font-semibold tabular-nums text-emerald-700 dark:text-emerald-400">
          {t(
            `Με παρέα ${cost.groupDiscountMinSize}+ ατόμων: εισιτήριο €${cost.groupDiscountTicketEur} (-${cost.groupDiscountPercent}%)`,
            `Group of ${cost.groupDiscountMinSize}+: ticket €${cost.groupDiscountTicketEur} (-${cost.groupDiscountPercent}%)`,
          )}
        </p>
      )}

      {/* Optional toggle to compare with vs without coffee/drinks/food */}
      {showVenueToggle && (
        <button
          type="button"
          role="checkbox"
          aria-checked={includeExtras}
          onClick={() => setIncludeExtras((v) => !v)}
          data-cost-toggle-extras=""
          className="tap-area flex w-full items-center gap-2 border-t border-border/70 pt-2.5 text-left"
        >
          <span
            className={cn(
              'flex h-4 w-4 shrink-0 items-center justify-center rounded border transition-colors',
              includeExtras
                ? 'border-accent bg-accent text-accent-fg'
                : 'border-border-strong bg-surface',
            )}
            aria-hidden
          >
            {includeExtras && <Check className="h-3 w-3" />}
          </span>
          <span className="text-2xs font-medium text-ink-muted">
            {t(
              'Υπολογισμός ενδεικτικού καφέ / φαγητού στον χώρο',
              'Include typical coffee, drinks or food at venue',
            )}
          </span>
        </button>
      )}
    </section>
  );
}
