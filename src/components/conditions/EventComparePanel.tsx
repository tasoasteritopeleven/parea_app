import { useEffect, useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { toast } from 'sonner';
import {
  Activity,
  AlertTriangle,
  ArrowLeft,
  Backpack,
  Car,
  Check,
  CheckCircle2,
  Clock,
  CloudRain,
  CloudSun,
  Euro,
  Footprints,
  LocateFixed,
  MessageSquare,
  Plus,
  Send,
  ShieldAlert,
  ShieldCheck,
  Sparkles,
  Users,
  X,
} from 'lucide-react';
import { EventCoverImg } from '../common/EventCoverImg';
import { useStore } from '../../store';
import { useChatStore } from '../../store/chatStore';
import { useLanguage } from '../../lib/i18n';
import { cn } from '../../lib/utils';
import { canOpenConversation } from '../../lib/chatPermissions';
import { countNoun } from '../../lib/plural';
import { formatPlanWhen } from '../../lib/dateLocale';
import { getEventDateRange } from '../../lib/eventCalendarExport';
import { isLiveCatalogEvent } from '../../lib/eventDisplay';
import {
  buildEventComparison,
  MAX_COMPARE_EVENTS,
  type CompareEventInput,
  type ComparePriority,
  type PrepEffort,
} from '../../lib/conditions/compare';
import { SETTING_LABEL } from '../../lib/conditions/setting';
import { TRAFFIC_LABEL, type TrafficLevel } from '../../lib/conditions/traffic';
import {
  compareTransportModes,
  pickNonCarAlternative,
  type ParkingDifficulty,
} from '../../lib/conditions/transport';
import { getEventCarpoolOffers, summarizeCarpool, CARPOOL_UPDATED_EVENT } from '../../lib/conditions/carpool';
import { formatEuroRange } from '../../lib/conditions/outingCost';
import {
  inferEventVibeEnergy,
  matchUserVibeProfile,
  type SoloFriendliness,
} from '../../lib/conditions/vibeFit';
import {
  formatPlanBComparisonPoll,
  type PlanBCompareContext,
} from '../../lib/conditions/backupPlan';
import { weatherKind, WEATHER_LABEL } from '../../lib/conditions/weather';
import { HOME_COMPARE_ORIGIN } from '../../lib/homeEventCompare';
import { useForecast, useMyLocation, useTravelTime } from '../../hooks/useConditions';
import type { Event } from '../../types';
import { WeatherIcon } from './WeatherIcon';

const hm = (d: Date) =>
  `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;

const formatDuration = (hours: number, isGreek: boolean) => {
  const rounded = Math.round(hours * 2) / 2;
  const label = Number.isInteger(rounded) ? String(rounded) : rounded.toFixed(1);
  return isGreek ? `${label}ώ` : `${label}h`;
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

const PARKING_TEXT: Record<ParkingDifficulty, string> = {
  easy: 'text-emerald-700 dark:text-emerald-400',
  moderate: 'text-amber-700 dark:text-amber-400',
  hard: 'text-rose-700 dark:text-rose-400',
};

const SOLO_TEXT: Record<SoloFriendliness, string> = {
  ideal: 'text-emerald-700 dark:text-emerald-400',
  easy: 'text-ink-muted',
  better_with_group: 'text-amber-700 dark:text-amber-400',
};

const EFFORT_STYLE: Record<PrepEffort, { el: string; en: string; cls: string }> = {
  light: {
    el: 'Χαλαρή προετοιμασία',
    en: 'Light prep',
    cls: 'text-emerald-700 dark:text-emerald-400',
  },
  moderate: {
    el: 'Μέτρια προετοιμασία',
    en: 'Moderate prep',
    cls: 'text-amber-700 dark:text-amber-400',
  },
  specialized: {
    el: 'Ειδικός εξοπλισμός',
    en: 'Specialized gear',
    cls: 'text-rose-700 dark:text-rose-400',
  },
};

const PRIORITIES: Array<{ id: ComparePriority; el: string; en: string }> = [
  { id: 'balanced', el: 'Ισορροπημένα', en: 'Balanced' },
  { id: 'commute', el: 'Πρόσβαση', en: 'Commute' },
  { id: 'weather', el: 'Καιρός', en: 'Weather' },
  { id: 'prep', el: 'Εξοπλισμός', en: 'Gear' },
  { id: 'cost', el: 'Κόστος', en: 'Cost' },
];

/** Fixed-slot hook fetching live forecast & travel time for a single comparison slot. */
function useCompareSlot(event: Event | undefined, origin: { lat: number; lng: number } | null) {
  const lat = typeof event?.lat === 'number' ? event.lat : undefined;
  const lng = typeof event?.lng === 'number' ? event.lng : undefined;
  const coords = lat !== undefined && lng !== undefined ? { lat, lng } : null;
  const start = useMemo(() => (event ? getEventDateRange(event)?.start ?? null : null), [event]);
  const { forecast } = useForecast(lat, lng);
  const travel = useTravelTime(origin, coords, start);
  return { forecast, travel };
}

interface EventComparePanelProps {
  events: Event[];
  onRemove: (eventId: string) => void;
  onFocusSingle: (eventId: string) => void;
  onOpenEvent: (eventId: string) => void;
  onRequestAdd?: () => void;
  onSwitchToCombo?: () => void;
  /** Active when opened automatically (rain/cancellation) or via «Σύγκριση εναλλακτικών». */
  planBContext?: PlanBCompareContext;
  /** Optional callback before navigating to the group chat after sending the poll. */
  onNavigateChat?: () => void;
}

/**
 * Minimalist, self-explanatory side-by-side event comparison matrix inside
 * the global WeatherSheet widget & Plan B modal. Evaluates real Open-Meteo
 * weather, road traffic & travel time, inferred equipment/props, cost, vibe,
 * and live attendance — plus 1-tap «Αλλαγή πλάνου» group poll when in Plan B mode.
 */
export function EventComparePanel({
  events,
  onRemove,
  onFocusSingle,
  onOpenEvent,
  onRequestAdd,
  onSwitchToCombo,
  planBContext,
  onNavigateChat,
}: EventComparePanelProps) {
  const { t, language } = useLanguage();
  const isGreek = language === 'el';
  const navigate = useNavigate();
  const groups = useStore((s) => s.groups);
  const users = useStore((s) => s.users);
  const me = useStore((s) => s.currentUser);
  const companyJoinRequests = useStore((s) => s.companyJoinRequests);
  const blockedUserIds = useStore((s) => s.blockedUserIds);
  const ensureConversation = useChatStore((s) => s.ensureEventGroupConversation);
  const sendRichMessage = useChatStore((s) => s.sendRichMessage);
  const location = useMyLocation();
  const origin = location.position ?? HOME_COMPARE_ORIGIN;
  const { forecast: originForecast } = useForecast(origin.lat, origin.lng);
  const [priority, setPriority] = useState<ComparePriority>(
    planBContext?.trigger === 'weather' ? 'weather' : 'balanced',
  );
  const [sentPollGroupId, setSentPollGroupId] = useState<string | null>(null);
  const [copiedPoll, setCopiedPoll] = useState(false);
  const [carpoolRev, setCarpoolRev] = useState(0);

  useEffect(() => {
    const onCarpool = () => setCarpoolRev((n) => n + 1);
    window.addEventListener(CARPOOL_UPDATED_EVENT, onCarpool);
    return () => window.removeEventListener(CARPOOL_UPDATED_EVENT, onCarpool);
  }, []);

  useEffect(() => {
    setSentPollGroupId(null);
    setCopiedPoll(false);
    if (planBContext?.trigger === 'weather') {
      setPriority('weather');
    }
  }, [planBContext?.anchorEvent.id, planBContext?.trigger]);

  // Unconditionally invoke fixed 4 slots to satisfy React Rules of Hooks.
  const s0 = useCompareSlot(events[0], origin);
  const s1 = useCompareSlot(events[1], origin);
  const s2 = useCompareSlot(events[2], origin);
  const s3 = useCompareSlot(events[3], origin);

  const comparison = useMemo(() => {
    void carpoolRev;
    const slots = [s0, s1, s2, s3];
    const inputs: CompareEventInput[] = events.slice(0, MAX_COMPARE_EVENTS).map((event, idx) => ({
      event,
      forecast: slots[idx].forecast,
      travel: slots[idx].travel,
      groups,
      originForecast,
    }));
    return buildEventComparison(inputs, priority, {
      origin,
      users,
      selfUserId: me?.id ?? null,
    });
  }, [events, s0, s1, s2, s3, groups, priority, origin, originForecast, users, me?.id, carpoolRev]);

  const winner = comparison.items.find((i) => i.event.id === comparison.winnerId) ?? null;
  const count = comparison.items.length;
  const gridColsClass =
    count === 2
      ? 'grid-cols-2'
      : count === 3
        ? 'grid-cols-3 min-w-[460px]'
        : 'grid-cols-4 min-w-[600px]';

  // Active group for sending the 1-tap «Αλλαγή πλάνου» poll (prefers the anchor event's group)
  const targetGroup = useMemo(() => {
    if (!me || !planBContext) return undefined;
    const anchorGroup = groups.find(
      (g) =>
        g.eventId === planBContext.anchorEvent.id &&
        g.members.includes(me.id) &&
        (planBContext.trigger === 'cancelled' || g.status === 'pending' || g.status === 'confirmed'),
    );
    if (anchorGroup) return anchorGroup;
    const comparedIds = new Set(events.map((e) => e.id));
    return groups.find(
      (g) => comparedIds.has(g.eventId) && g.members.includes(me.id) && g.status !== 'cancelled',
    );
  }, [me, planBContext, groups, events]);

  // Keep poll alternatives synced with what's currently visible in the compare matrix
  const activePlanBBackups = useMemo(() => {
    if (!planBContext) return [];
    const visibleIds = new Set(events.map((e) => e.id));
    const filtered = planBContext.backups.filter((b) => visibleIds.has(b.event.id));
    return filtered.length > 0 ? filtered : planBContext.backups;
  }, [planBContext, events]);

  const sendPlanBPoll = async () => {
    if (!planBContext || activePlanBBackups.length === 0) return;

    const poll = formatPlanBComparisonPoll({
      originalTitle: planBContext.anchorEvent.title,
      backups: activePlanBBackups,
      trigger: planBContext.trigger,
      rainChance: planBContext.rainChance,
      formatWhen: (ev) => formatPlanWhen(ev.date, ev.time, language),
      isGreek,
    });

    if (me && targetGroup) {
      const conversationId = ensureConversation({
        groupId: targetGroup.id,
        eventId: targetGroup.eventId,
        title: planBContext.anchorEvent.title,
        participantUserIds: targetGroup.members,
        selfUserId: me.id,
      });
      const conv = useChatStore.getState().conversations.find((c) => c.id === conversationId);
      if (!conv) return;
      const perm = canOpenConversation(me, conv, {
        groups,
        companyJoinRequests,
        blockedUserIds,
      });
      if (!perm.canSend) {
        toast.error(
          perm.reasonIfLocked
            ? t(perm.reasonIfLocked.el, perm.reasonIfLocked.en)
            : t('Η συνομιλία είναι κλειδωμένη', 'Conversation is locked'),
        );
        return;
      }

      sendRichMessage({
        conversationId,
        senderId: me.id,
        body: poll.body,
        type: 'poll',
        poll: {
          id: `planb_cmp_poll_${Date.now()}`,
          question: poll.question,
          options: poll.options.map((label, idx) => ({
            id: `pbopt_${idx}`,
            label,
            voterIds: [],
          })),
        },
      });

      setSentPollGroupId(targetGroup.id);
      toast.success(
        t(
          'Η ψηφοφορία «Αλλαγή πλάνου» στάλθηκε στο chat της παρέας',
          '“Change of plan” poll sent to your group chat',
        ),
      );
      return;
    }

    // No group joined on this event yet: copy formatted poll cleanly so the button always works
    try {
      const textToCopy = `${poll.question}\n${poll.body}`;
      await navigator.clipboard?.writeText(textToCopy);
      setCopiedPoll(true);
      toast.success(
        t(
          'Αντιγράφηκε η πρόταση «Αλλαγή πλάνου» — μπες σε παρέα για άμεση ψηφοφορία στο chat',
          'Copied “Change of plan” proposal — join a group to post polls directly in chat',
        ),
      );
    } catch {
      toast.info(
        t(
          'Μπες στην παρέα της εκδήλωσης για να στείλεις απευθείας ψηφοφορία στο chat.',
          'Join the event group to send this poll straight to group chat.',
        ),
      );
    }
  };

  return (
    <div className="space-y-3.5" data-event-compare="" data-planb-compare={planBContext ? planBContext.trigger : undefined}>
      {/* 1. Plan B Auto-Comparison Banner OR standard Schedule context banner */}
      {planBContext ? (
        <div
          className={cn(
            'space-y-2.5 rounded-2xl border p-3 shadow-soft',
            planBContext.trigger === 'cancelled'
              ? 'border-rose-500/35 bg-rose-500/8'
              : planBContext.trigger === 'weather'
                ? 'border-amber-500/35 bg-amber-500/8'
                : 'border-accent/30 bg-accent-soft/35',
          )}
          data-planb-banner=""
        >
          <div className="flex items-start justify-between gap-2">
            <div className="flex min-w-0 flex-1 items-start gap-2">
              {planBContext.trigger === 'cancelled' ? (
                <ShieldAlert className="mt-0.5 h-4 w-4 shrink-0 text-rose-600 dark:text-rose-400" aria-hidden />
              ) : planBContext.trigger === 'weather' ? (
                <CloudRain className="mt-0.5 h-4 w-4 shrink-0 text-amber-600 dark:text-amber-400" aria-hidden />
              ) : (
                <ShieldCheck className="mt-0.5 h-4 w-4 shrink-0 text-accent" aria-hidden />
              )}
              <div className="min-w-0 flex-1">
                <p className="text-xs font-bold leading-snug text-ink">
                  {planBContext.trigger === 'cancelled'
                    ? t(
                        `Ακυρώθηκε το «${planBContext.anchorEvent.title}»`,
                        `“${planBContext.anchorEvent.title}” was cancelled`,
                      )
                    : planBContext.trigger === 'weather'
                      ? t(
                          `Βροχή${typeof planBContext.rainChance === 'number' ? ` ${planBContext.rainChance}%` : ''} στο «${planBContext.anchorEvent.title}»`,
                          `Rain${typeof planBContext.rainChance === 'number' ? ` ${planBContext.rainChance}%` : ''} at “${planBContext.anchorEvent.title}”`,
                        )
                      : t(
                          `Σύγκριση Πλάνου Β για «${planBContext.anchorEvent.title}»`,
                          `Plan B comparison for “${planBContext.anchorEvent.title}”`,
                        )}
                </p>
                <p className="mt-0.5 text-2xs font-medium leading-snug text-ink-muted">
                  {t(
                    `Σύγκριση με ${countNoun(activePlanBBackups.length, 'καλύτερη εναλλακτική', 'καλύτερες εναλλακτικές')} (κλειστός χώρος / κοντά σας).`,
                    `Comparing ${countNoun(activePlanBBackups.length, 'top backup', 'top backups')} (indoor / nearby).`,
                  )}
                </p>
              </div>
            </div>

            {planBContext.onBackToOriginal && (
              <button
                type="button"
                onClick={planBContext.onBackToOriginal}
                className="tap-area inline-flex min-h-7 shrink-0 items-center gap-1 whitespace-nowrap rounded-lg border border-border bg-surface-raised px-2 text-2xs font-semibold text-ink-muted transition-colors hover:text-ink"
              >
                <ArrowLeft className="h-3 w-3" aria-hidden />
                {t('Αρχική', 'Original')}
              </button>
            )}
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {sentPollGroupId ? (
              <button
                type="button"
                onClick={() => {
                  onNavigateChat?.();
                  navigate(`/chat/${sentPollGroupId}`);
                }}
                data-planb-open-chat=""
                className="tap-area inline-flex min-h-8 flex-1 items-center justify-center gap-1.5 rounded-xl border border-emerald-500/45 bg-emerald-500/12 px-3 text-xs font-bold text-emerald-800 transition-colors hover:bg-emerald-500/20 dark:text-emerald-300"
              >
                <MessageSquare className="h-3.5 w-3.5 shrink-0" aria-hidden />
                {t('Στάλθηκε στο chat · Άνοιγμα ψηφοφορίας', 'Sent to chat · Open poll')}
              </button>
            ) : (
              <button
                type="button"
                onClick={sendPlanBPoll}
                data-planb-send-poll=""
                className="tap-area inline-flex min-h-8 flex-1 items-center justify-center gap-1.5 rounded-xl bg-accent px-3 text-xs font-bold text-accent-fg shadow-soft transition-colors hover:bg-accent-strong"
              >
                {copiedPoll ? (
                  <>
                    <Check className="h-3.5 w-3.5 shrink-0" aria-hidden />
                    {t('Αντιγράφηκε · Ψηφοφορία «Αλλαγή πλάνου»', 'Copied · “Change of plan” poll')}
                  </>
                ) : (
                  <>
                    <Send className="h-3.5 w-3.5 shrink-0" aria-hidden />
                    {targetGroup
                      ? t('Ψηφοφορία «Αλλαγή πλάνου» στην παρέα', 'Send “Change of plan” poll to group')
                      : t('Ψηφοφορία «Αλλαγή πλάνου» (αντιγραφή)', 'Share “Change of plan” poll')}
                  </>
                )}
              </button>
            )}
          </div>
        </div>
      ) : (
        <div
          className={cn(
            'flex items-center gap-2 rounded-xl border px-3 py-2 text-xs font-medium',
            comparison.schedule.hasOverlap
              ? 'border-amber-500/35 bg-amber-500/10 text-amber-900 dark:text-amber-200'
              : 'border-emerald-500/30 bg-emerald-500/10 text-emerald-900 dark:text-emerald-200',
          )}
        >
          {comparison.schedule.hasOverlap ? (
            <>
              <AlertTriangle className="h-3.5 w-3.5 shrink-0 text-amber-600 dark:text-amber-400" aria-hidden />
              <span>
                {t(
                  'Χρονική σύγκρουση — οι εκδηλώσεις συμπίπτουν. Δες ποια σε βολεύει περισσότερο.',
                  'Time conflict — these events overlap. See which fits you best.',
                )}
              </span>
            </>
          ) : (
            <div className="flex w-full flex-wrap items-center justify-between gap-2">
              <span className="flex min-w-0 flex-1 items-center gap-2">
                <CheckCircle2 className="h-3.5 w-3.5 shrink-0 text-emerald-600 dark:text-emerald-400" aria-hidden />
                <span>
                  {t(
                    'Δεν συμπίπτουν — μπορείς να τις συνδυάσεις στο «Πλάνο ημέρας».',
                    'No time overlap — combine them in «Day Plan».',
                  )}
                </span>
              </span>
              {onSwitchToCombo && (
                <button
                  type="button"
                  onClick={onSwitchToCombo}
                  className="tap-area inline-flex min-h-7 shrink-0 items-center rounded-full bg-surface-raised px-2.5 text-2xs font-bold text-ink shadow-soft transition-colors hover:bg-surface"
                >
                  {t('Πλάνο ημέρας', 'Day Plan')}
                </button>
              )}
            </div>
          )}
        </div>
      )}

      {/* 2. Priority selector strip */}
      <div className="space-y-1.5">
        <p className="text-2xs font-semibold text-ink-muted">
          {t('Τι μετράει πιο πολύ για εσένα;', 'What matters most to you?')}
        </p>
        <div
          role="radiogroup"
          aria-label={t('Κριτήριο σύγκρισης', 'Comparison priority')}
          className="scrollbar-hide -mx-1 flex gap-1.5 overflow-x-auto px-1 pb-0.5"
        >
          {PRIORITIES.map((p) => {
            const active = priority === p.id;
            return (
              <button
                key={p.id}
                type="button"
                role="radio"
                aria-checked={active}
                onClick={() => setPriority(p.id)}
                className={cn(
                  'tap-area inline-flex min-h-7 shrink-0 items-center rounded-full border px-2.5 text-2xs font-semibold transition-colors',
                  active
                    ? 'border-accent bg-accent text-accent-fg shadow-soft'
                    : 'border-border bg-surface text-ink-muted hover:bg-surface-raised hover:text-ink',
                )}
              >
                {t(p.el, p.en)}
              </button>
            );
          })}
        </div>
      </div>

      {/* 3. Smart verdict banner */}
      {winner && (
        <div
          className="flex flex-wrap items-center justify-between gap-2.5 rounded-2xl border border-accent/35 bg-accent-soft/45 p-3 shadow-soft"
          data-compare-winner={winner.event.id}
        >
          <div className="flex min-w-0 flex-1 items-center gap-2.5">
            <div className="h-10 w-10 shrink-0 overflow-hidden rounded-xl border border-border/70 bg-surface">
              <EventCoverImg event={winner.event} alt="" className="h-full w-full object-cover" />
            </div>
            <div className="min-w-0 flex-1">
              <div className="flex items-center gap-1.5">
                <span className="inline-flex items-center gap-1 text-2xs font-bold text-accent-strong">
                  <Sparkles className="h-3 w-3 shrink-0" aria-hidden />
                  {t('Πιο βολική επιλογή', 'Best overall fit')}
                </span>
                <span className="text-2xs font-extrabold tabular-nums text-accent-strong">
                  {winner.scores.overall}%
                </span>
              </div>
              <p className="truncate text-xs font-bold text-ink">{winner.event.title}</p>
              <p className="truncate text-2xs font-medium text-ink-muted">
                {winner.reasons.map((r) => t(r.el, r.en)).join(' · ')}
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={() => onOpenEvent(winner.event.id)}
            className="tap-area inline-flex min-h-8 shrink-0 items-center rounded-full bg-accent px-3 text-xs font-bold text-accent-fg transition-colors hover:bg-accent-strong"
          >
            {t('Επιλέγω αυτή', 'Pick this')}
          </button>
        </div>
      )}

      {/* Optional 1-tap location activation for exact travel time & road traffic */}
      {location.status !== 'on' && location.status !== 'unsupported' && (
        <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-border/80 bg-surface px-3 py-2">
          <p className="min-w-0 flex-1 text-2xs font-medium text-ink-muted">
            {location.status === 'denied'
              ? t(
                  'Η τοποθεσία είναι κλειστή — δείχνουμε τη συνηθισμένη κίνηση ώρας.',
                  'Location is blocked — showing typical traffic for each hour.',
                )
              : t(
                  'Ενεργοποίησε τοποθεσία για ακριβή χρόνο διαδρομής & κίνηση σε κάθε εκδήλωση.',
                  'Enable location for exact travel time & traffic to each event.',
                )}
          </p>
          <button
            type="button"
            onClick={location.enable}
            disabled={location.status === 'asking'}
            className="tap-area inline-flex min-h-7 shrink-0 items-center gap-1 rounded-full border border-border bg-surface-raised px-2.5 text-2xs font-bold text-ink transition-colors hover:border-accent/50 disabled:opacity-60"
          >
            <LocateFixed className="h-3 w-3 text-accent" aria-hidden />
            {location.status === 'asking' ? t('Αναμονή…', 'Waiting…') : t('Από το σημείο μου', 'From my spot')}
          </button>
        </div>
      )}

      {/* 4. Side-by-side comparison matrix */}
      <div className="-mx-1 overflow-x-auto px-1 pb-1">
        <div className="space-y-2.5">
          {/* Column headers: Event cards with cover, title, overall bar & remove button */}
          <div className={cn('grid gap-2', gridColsClass)}>
            {comparison.items.map((item) => {
              const isOverlapping = comparison.schedule.overlapIds.has(item.event.id);
              return (
                <div
                  key={item.event.id}
                  className={cn(
                    'relative flex flex-col justify-between gap-2 rounded-2xl border p-2.5 transition-colors',
                    item.isWinner
                      ? 'border-accent/60 bg-accent-soft/25 shadow-soft'
                      : 'border-border bg-surface-raised',
                  )}
                >
                  <button
                    type="button"
                    onClick={() => onRemove(item.event.id)}
                    aria-label={t(`Αφαίρεση ${item.event.title}`, `Remove ${item.event.title}`)}
                    className="absolute right-2 top-2 z-10 flex h-6 w-6 items-center justify-center rounded-full border border-white/25 bg-black/45 text-white backdrop-blur-sm transition-colors hover:bg-black/65"
                  >
                    <X className="h-3 w-3" aria-hidden />
                  </button>

                  <button
                    type="button"
                    onClick={() => onFocusSingle(item.event.id)}
                    className="group text-left"
                    title={t('Δες αναλυτικά το «Πριν πας»', 'Inspect full «Before you go»')}
                  >
                    <div className="relative h-20 w-full overflow-hidden rounded-xl bg-surface">
                      <EventCoverImg
                        event={item.event}
                        alt=""
                        className={cn(
                          'h-full w-full object-cover transition-transform duration-300 group-hover:scale-105',
                          !isLiveCatalogEvent(item.event) && 'grayscale',
                        )}
                      />
                      <div className="absolute inset-0 bg-gradient-to-t from-black/65 via-black/15 to-transparent" />
                      <span
                        className={cn(
                          'absolute bottom-1.5 left-1.5 inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-2xs font-extrabold tabular-nums backdrop-blur-md',
                          item.isWinner
                            ? 'bg-accent text-accent-fg'
                            : 'border border-white/20 bg-black/50 text-white',
                        )}
                      >
                        {item.isWinner && <Check className="h-2.5 w-2.5" aria-hidden />}
                        {item.scores.overall}%
                      </span>
                    </div>
                    <p className="mt-2 line-clamp-2 text-xs font-bold leading-snug text-ink group-hover:text-accent-strong">
                      {item.event.title}
                    </p>
                  </button>

                  <div className="space-y-1">
                    <div className="flex items-center justify-between gap-1 text-2xs font-medium text-ink-muted">
                      <span className="truncate">{formatPlanWhen(item.event.date, item.event.time, language)}</span>
                      <span className="shrink-0 tabular-nums">{formatDuration(item.durationHours, isGreek)}</span>
                    </div>
                    {planBContext && item.event.id === planBContext.anchorEvent.id ? (
                      <span className="inline-flex items-center gap-1 text-2xs font-semibold text-amber-700 dark:text-amber-400">
                        {t('Αρχικό πλάνο', 'Original plan')}
                      </span>
                    ) : isOverlapping ? (
                      <span className="inline-flex items-center gap-1 text-2xs font-semibold text-amber-700 dark:text-amber-400">
                        <Clock className="h-2.5 w-2.5 shrink-0" aria-hidden />
                        {t('Ίδια ώρα', 'Same slot')}
                      </span>
                    ) : null}
                    <div className="h-1.5 w-full overflow-hidden rounded-full bg-surface" aria-hidden>
                      <div
                        className={cn(
                          'h-full rounded-full transition-all duration-300',
                          item.isWinner ? 'bg-accent' : 'bg-ink-muted/40',
                        )}
                        style={{ width: `${item.scores.overall}%` }}
                      />
                    </div>
                  </div>
                </div>
              );
            })}
          </div>

          {/* Row 1: Commute, Road Traffic & Parking */}
          <div className="rounded-2xl border border-border/80 bg-surface/65 p-2.5">
            <h3 className="mb-2 flex items-center gap-1.5 text-2xs font-bold uppercase tracking-wide text-ink-muted">
              <Car className="h-3.5 w-3.5 text-accent" aria-hidden />
              {t('Πρόσβαση, Κίνηση & Πάρκινγκ', 'Commute, Traffic & Parking')}
            </h3>
            <div className={cn('grid gap-2', gridColsClass)}>
              {comparison.items.map((item) => {
                const isBest = comparison.best.commute.has(item.event.id);
                const modeCmp = compareTransportModes({
                  event: item.event,
                  origin: location.position,
                  travel: item.travel,
                  start: item.start,
                });
                const parking = modeCmp.parking;
                const alt = pickNonCarAlternative(modeCmp);
                const carpoolInfo = summarizeCarpool(
                  getEventCarpoolOffers({
                    event: item.event,
                    groups,
                    users,
                    selfUserId: me?.id ?? 'guest_self',
                  }),
                );
                return (
                  <div
                    key={item.event.id}
                    className={cn(
                      'rounded-xl border p-2.5 text-xs',
                      isBest
                        ? 'border-emerald-500/40 bg-emerald-500/10'
                        : 'border-border/60 bg-surface-raised',
                    )}
                  >
                    {item.travel && item.leaveAt ? (
                      <>
                        <p className="flex items-center gap-1 font-bold tabular-nums text-ink">
                          {item.travel.mode === 'walk' ? (
                            <Footprints className="h-3.5 w-3.5 shrink-0 text-accent" aria-hidden />
                          ) : (
                            <Car className="h-3.5 w-3.5 shrink-0 text-accent" aria-hidden />
                          )}
                          ~{item.travel.minutes}′ · {item.travel.km.toFixed(1)} km
                        </p>
                        <p className="mt-0.5 text-2xs font-medium text-ink-muted tabular-nums">
                          {t('Αναχώρηση', 'Leave')} {hm(item.leaveAt)}
                        </p>
                      </>
                    ) : (
                      <p className="truncate font-bold text-ink">
                        {item.event.locationArea || t('Αθήνα', 'Athens')}
                      </p>
                    )}

                    <p className={cn('mt-1 flex items-center gap-1.5 text-2xs font-semibold', TRAFFIC_TEXT[item.traffic])}>
                      <span className={cn('h-1.5 w-1.5 shrink-0 rounded-full', TRAFFIC_DOT[item.traffic])} aria-hidden />
                      {t(TRAFFIC_LABEL[item.traffic].el, TRAFFIC_LABEL[item.traffic].en)}
                    </p>
                    <p
                      className={cn('mt-0.5 truncate text-2xs font-semibold', PARKING_TEXT[parking.difficulty])}
                      data-compare-parking={parking.difficulty}
                    >
                      {t(parking.labelEl, parking.labelEn)}
                    </p>
                    {alt && item.travel?.mode === 'drive' && (
                      <p className="mt-0.5 truncate text-2xs font-medium tabular-nums text-ink-muted">
                        {alt.mode === 'walk'
                          ? t(`ή περπάτημα ~${alt.minutes}′`, `or walk ~${alt.minutes}m`)
                          : t(`ή ΜΜΜ ~${alt.minutes}′`, `or transit ~${alt.minutes}m`)}
                      </p>
                    )}
                    {carpoolInfo.driverCount > 0 && (
                      <p
                        className="mt-0.5 truncate text-2xs font-semibold tabular-nums text-emerald-700 dark:text-emerald-400"
                        data-compare-carpool={carpoolInfo.totalFreeSeats}
                      >
                        {t(
                          `Carpool: ${countNoun(carpoolInfo.totalFreeSeats, 'θέση', 'θέσεις')}`,
                          `Carpool: ${countNoun(carpoolInfo.totalFreeSeats, 'seat', 'seats')}`,
                        )}
                      </p>
                    )}
                  </div>
                );
              })}
            </div>
          </div>

          {/* Row 2: Weather & Venue Comfort */}
          <div className="rounded-2xl border border-border/80 bg-surface/65 p-2.5">
            <h3 className="mb-2 flex items-center gap-1.5 text-2xs font-bold uppercase tracking-wide text-ink-muted">
              <CloudSun className="h-3.5 w-3.5 text-accent" aria-hidden />
              {t('Καιρός & Χώρος', 'Weather & Venue')}
            </h3>
            <div className={cn('grid gap-2', gridColsClass)}>
              {comparison.items.map((item) => {
                const isBest = comparison.best.weather.has(item.event.id);
                const kind = item.hour ? weatherKind(item.hour.code) : null;
                return (
                  <div
                    key={item.event.id}
                    className={cn(
                      'rounded-xl border p-2.5 text-xs',
                      isBest
                        ? 'border-emerald-500/40 bg-emerald-500/10'
                        : 'border-border/60 bg-surface-raised',
                    )}
                  >
                    {item.hour && kind ? (
                      <>
                        <p className="flex items-center gap-1.5 font-bold tabular-nums text-ink">
                          <WeatherIcon kind={kind} isDay={item.hour.isDay} className="h-4 w-4 shrink-0" />
                          <span>{item.hour.tempC}°</span>
                          <span className="truncate text-2xs font-medium text-ink-muted">
                            {t(WEATHER_LABEL[kind].el, WEATHER_LABEL[kind].en)}
                          </span>
                        </p>
                        <p className="mt-0.5 text-2xs font-medium tabular-nums text-ink-muted">
                          {t('Βροχή', 'Rain')} {item.hour.rainChance}%
                          {item.hour.windKmh >= 20 ? ` · ${item.hour.windKmh} km/h` : ''}
                        </p>
                      </>
                    ) : (
                      <p className="text-2xs font-medium text-ink-muted">
                        {t('Χωρίς πρόγνωση ακόμη', 'No forecast yet')}
                      </p>
                    )}
                    <p className="mt-1 text-2xs font-semibold text-ink">
                      {t(SETTING_LABEL[item.setting].el, SETTING_LABEL[item.setting].en)}
                    </p>
                  </div>
                );
              })}
            </div>
          </div>

          {/* Row 3: Required Gear, Props & Prep */}
          <div className="rounded-2xl border border-border/80 bg-surface/65 p-2.5">
            <h3 className="mb-2 flex items-center gap-1.5 text-2xs font-bold uppercase tracking-wide text-ink-muted">
              <Backpack className="h-3.5 w-3.5 text-accent" aria-hidden />
              {t('Εξοπλισμός & Προετοιμασία', 'Gear & Prep Needed')}
            </h3>
            <div className={cn('grid gap-2', gridColsClass)}>
              {comparison.items.map((item) => {
                const isBest = comparison.best.prep.has(item.event.id);
                const eff = EFFORT_STYLE[item.prep.effort];
                return (
                  <div
                    key={item.event.id}
                    className={cn(
                      'rounded-xl border p-2.5 text-xs',
                      isBest
                        ? 'border-emerald-500/40 bg-emerald-500/10'
                        : 'border-border/60 bg-surface-raised',
                    )}
                  >
                    <p className={cn('text-2xs font-bold', eff.cls)}>{t(eff.el, eff.en)}</p>
                    <ul className="mt-1.5 space-y-1">
                      {item.prep.items.map((prop) => (
                        <li
                          key={prop.id}
                          className="flex items-start gap-1.5 text-2xs font-medium leading-snug text-ink"
                        >
                          <span className="mt-1.5 h-1 w-1 shrink-0 rounded-full bg-ink-muted" aria-hidden />
                          <span>{t(prop.el, prop.en)}</span>
                        </li>
                      ))}
                    </ul>
                  </div>
                );
              })}
            </div>
          </div>

          {/* Row 3.5: Social Energy & Vibe Fit */}
          <div className="rounded-2xl border border-border/80 bg-surface/65 p-2.5" data-compare-vibe-row="">
            <h3 className="mb-2 flex items-center gap-1.5 text-2xs font-bold uppercase tracking-wide text-ink-muted">
              <Activity className="h-3.5 w-3.5 text-accent" aria-hidden />
              {t('Κοινωνική ενέργεια & Ύφος', 'Social Energy & Vibe')}
            </h3>
            <div className={cn('grid gap-2', gridColsClass)}>
              {comparison.items.map((item) => {
                const vibe = inferEventVibeEnergy(item.event, groups);
                const match = matchUserVibeProfile(vibe, me?.vibe);
                return (
                  <div
                    key={item.event.id}
                    className={cn(
                      'rounded-xl border p-2.5 text-xs',
                      match?.fit === 'great'
                        ? 'border-emerald-500/40 bg-emerald-500/10'
                        : 'border-border/60 bg-surface-raised',
                    )}
                  >
                    <p className="font-bold text-ink">{t(vibe.socialLabelEl, vibe.socialLabelEn)}</p>
                    <p className="mt-0.5 text-2xs font-medium text-ink-muted">
                      {t(vibe.crowdNoteEl, vibe.crowdNoteEn)}
                    </p>
                    <p className="mt-1 text-2xs font-medium text-ink">
                      {t('Κούραση:', 'Effort:')} {t(vibe.physicalLabelEl, vibe.physicalLabelEn)}
                    </p>
                    <p className={cn('mt-0.5 text-2xs font-semibold', SOLO_TEXT[vibe.soloFit])}>
                      {t(vibe.soloLabelEl, vibe.soloLabelEn)}
                    </p>
                  </div>
                );
              })}
            </div>
          </div>

          {/* Row 4: Real Outing Cost & Attendance */}
          <div className="rounded-2xl border border-border/80 bg-surface/65 p-2.5" data-compare-cost-row="">
            <h3 className="mb-2 flex items-center gap-1.5 text-2xs font-bold uppercase tracking-wide text-ink-muted">
              <Euro className="h-3.5 w-3.5 text-accent" aria-hidden />
              {t('Πραγματικό κόστος & Συμμετοχή', 'Real Cost & Crowd')}
            </h3>
            <div className={cn('grid gap-2', gridColsClass)}>
              {comparison.items.map((item) => {
                const isBestCost = comparison.best.cost.has(item.event.id);
                const cost = item.outingCost;
                const commuteLabel =
                  cost.commuteMode === 'walk'
                    ? t('Περπάτημα', 'Walk')
                    : cost.commuteMode === 'transit'
                      ? t('ΜΜΜ', 'Transit')
                      : cost.commuteMode === 'carpool'
                        ? t('Carpool', 'Carpool')
                        : t('Αυτοκίνητο', 'Car');
                return (
                  <div
                    key={item.event.id}
                    className={cn(
                      'flex flex-col justify-between rounded-xl border p-2.5 text-xs',
                      isBestCost
                        ? 'border-emerald-500/40 bg-emerald-500/10'
                        : 'border-border/60 bg-surface-raised',
                    )}
                  >
                    <div>
                      <p className="font-extrabold tabular-nums text-ink">
                        {formatEuroRange(cost.totalMin, cost.totalMax, isGreek)}
                      </p>

                      <div className="mt-1.5 space-y-0.5 text-2xs font-medium tabular-nums text-ink-muted">
                        <div className="flex items-center justify-between gap-1">
                          <span className="truncate">{t('Είσοδος', 'Ticket')}</span>
                          <span className="shrink-0 font-semibold text-ink">
                            {cost.ticketEur === 0 ? t('Δωρεάν', 'Free') : `€${cost.ticketEur}`}
                          </span>
                        </div>
                        <div className="flex items-center justify-between gap-1">
                          <span className="truncate">{commuteLabel}</span>
                          <span className="shrink-0 text-ink">
                            {formatEuroRange(cost.commute.min, cost.commute.max, isGreek)}
                          </span>
                        </div>
                        <div className="flex items-center justify-between gap-1">
                          <span className="truncate">{t(cost.venueSpend.labelEl, cost.venueSpend.labelEn)}</span>
                          <span
                            className={cn(
                              'shrink-0',
                              cost.venueSpend.included && cost.venueSpend.max === 0
                                ? 'font-semibold text-emerald-700 dark:text-emerald-400'
                                : 'text-ink',
                            )}
                          >
                            {cost.venueSpend.included && cost.venueSpend.max === 0
                              ? t('Περιλ.', 'Incl.')
                              : formatEuroRange(cost.venueSpend.min, cost.venueSpend.max, isGreek)}
                          </span>
                        </div>
                      </div>

                      {cost.groupDiscountPercent && cost.groupDiscountMinSize && (
                        <p className="mt-1 truncate text-2xs font-semibold tabular-nums text-emerald-700 dark:text-emerald-400">
                          {t(
                            `-${cost.groupDiscountPercent}% παρέα ${cost.groupDiscountMinSize}+`,
                            `-${cost.groupDiscountPercent}% group ${cost.groupDiscountMinSize}+`,
                          )}
                        </p>
                      )}
                    </div>

                    <p className="mt-2 flex items-center gap-1 border-t border-border/60 pt-1.5 text-2xs font-medium text-ink-muted tabular-nums">
                      <Users className="h-3 w-3 shrink-0" aria-hidden />
                      {item.attendance.going > 0
                        ? t(
                            countNoun(item.attendance.going, 'άτομο', 'άτομα'),
                            countNoun(item.attendance.going, 'person', 'people'),
                          )
                        : t('Ανοιχτή', 'Open')}
                      {item.attendance.seatsLeft !== null &&
                        ` · ${t(
                          countNoun(item.attendance.seatsLeft, 'θέση', 'θέσεις'),
                          countNoun(item.attendance.seatsLeft, 'seat', 'seats'),
                        )}`}
                    </p>
                  </div>
                );
              })}
            </div>
          </div>

          {/* Row 5: Direct decision CTAs */}
          <div className={cn('grid gap-2 pt-0.5', gridColsClass)}>
            {comparison.items.map((item) => (
              <div key={item.event.id} className="flex flex-col gap-1.5">
                <button
                  type="button"
                  onClick={() => onOpenEvent(item.event.id)}
                  className={cn(
                    'tap-area inline-flex min-h-8 w-full items-center justify-center rounded-full px-3 text-xs font-bold transition-colors',
                    item.isWinner
                      ? 'bg-accent text-accent-fg shadow-soft hover:bg-accent-strong'
                      : 'border border-border bg-surface-raised text-ink hover:bg-surface',
                  )}
                >
                  {t('Άνοιγμα', 'Open')}
                </button>
                <button
                  type="button"
                  onClick={() => onFocusSingle(item.event.id)}
                  className="tap-area inline-flex min-h-7 w-full items-center justify-center text-2xs font-semibold text-ink-muted transition-colors hover:text-ink"
                >
                  {t('Αναλυτικά «Πριν πας»', 'Full «Before you go»')}
                </button>
              </div>
            ))}
          </div>
        </div>
      </div>

      {/* Quick add another event button when under max capacity */}
      {onRequestAdd && events.length < MAX_COMPARE_EVENTS && (
        <button
          type="button"
          onClick={onRequestAdd}
          className="tap-area inline-flex min-h-8 w-full items-center justify-center gap-1.5 rounded-xl border border-dashed border-border bg-surface/50 px-3 text-xs font-semibold text-ink-muted transition-colors hover:border-accent/50 hover:bg-surface hover:text-ink"
        >
          <Plus className="h-3.5 w-3.5 text-accent" aria-hidden />
          {t(
            `Προσθήκη ακόμη μίας εκδήλωσης (${events.length}/${MAX_COMPARE_EVENTS})`,
            `Add another event (${events.length}/${MAX_COMPARE_EVENTS})`,
          )}
        </button>
      )}
    </div>
  );
}
