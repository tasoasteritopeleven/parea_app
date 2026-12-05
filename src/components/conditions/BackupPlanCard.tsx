import { useEffect, useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { toast } from 'sonner';
import {
  ArrowRight,
  Check,
  ChevronDown,
  ChevronUp,
  MessageSquare,
  Scale,
  Send,
  ShieldCheck,
} from 'lucide-react';
import { EventCoverImg } from '../common/EventCoverImg';
import { useChatStore } from '../../store/chatStore';
import { useLanguage } from '../../lib/i18n';
import { cn } from '../../lib/utils';
import { formatPlanWhen } from '../../lib/dateLocale';
import { canOpenConversation } from '../../lib/chatPermissions';
import {
  findBackupEvents,
  formatBackupSwitchPoll,
  formatPlanBComparisonPoll,
  type BackupEventSuggestion,
  type PlanBTrigger,
} from '../../lib/conditions/backupPlan';
import type { Event, Group, User } from '../../types';
import type { CompanyJoinRequest } from '../../types/companyRequest';

interface BackupPlanCardProps {
  event: Event;
  allEvents: Event[];
  groups: Group[];
  trigger: PlanBTrigger;
  origin?: { lat: number; lng: number } | null;
  rainChance?: number | null;
  myGroup?: Group;
  me: User | null;
  companyJoinRequests: CompanyJoinRequest[];
  blockedUserIds: string[];
  onCompareBackups?: (
    backups: BackupEventSuggestion[],
    trigger: PlanBTrigger,
    rainChance?: number | null,
  ) => void;
  forceOpen?: boolean;
}

/**
 * Automatic «Πλάνο Β» (1-Tap Backup Switch): surfaces real nearby indoor /
 * weather-safe events from the live catalog, opens side-by-side comparison,
 * and lets a group send a 1-tap «Αλλαγή πλάνου» poll straight to group chat.
 */
export function BackupPlanCard({
  event,
  allEvents,
  groups,
  trigger,
  origin = null,
  rainChance = null,
  myGroup,
  me,
  companyJoinRequests,
  blockedUserIds,
  onCompareBackups,
  forceOpen = false,
}: BackupPlanCardProps) {
  const { t, language } = useLanguage();
  const isGreek = language === 'el';
  const navigate = useNavigate();
  const ensureConversation = useChatStore((s) => s.ensureEventGroupConversation);
  const sendRichMessage = useChatStore((s) => s.sendRichMessage);

  const urgent = trigger === 'cancelled' || trigger === 'weather' || forceOpen;
  const [open, setOpen] = useState(urgent);
  const [proposedIds, setProposedIds] = useState<string[]>([]);
  const [sentAllPoll, setSentAllPoll] = useState(false);

  useEffect(() => {
    if (urgent) setOpen(true);
  }, [urgent]);

  useEffect(() => {
    setProposedIds([]);
    setSentAllPoll(false);
  }, [event.id]);

  const backups = useMemo(
    () => findBackupEvents({ anchor: event, allEvents, groups, origin, limit: 3 }),
    [event, allEvents, groups, origin],
  );

  if (backups.length === 0) return null;

  const ensurePermittedConversation = (): string | null => {
    if (!me || !myGroup) return null;
    const conversationId = ensureConversation({
      groupId: myGroup.id,
      eventId: event.id,
      title: event.title,
      participantUserIds: myGroup.members,
      selfUserId: me.id,
    });
    const conv = useChatStore.getState().conversations.find((c) => c.id === conversationId);
    if (!conv) return null;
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
      return null;
    }
    return conversationId;
  };

  const proposeBackupToGroup = (backup: BackupEventSuggestion) => {
    if (!me || !myGroup) return;
    const conversationId = ensurePermittedConversation();
    if (!conversationId) return;

    const whenLabel = formatPlanWhen(backup.event.date, backup.event.time, language);
    const poll = formatBackupSwitchPoll({
      originalTitle: event.title,
      backup,
      trigger,
      whenLabel,
      isGreek,
    });

    sendRichMessage({
      conversationId,
      senderId: me.id,
      body: poll.body,
      type: 'poll',
      poll: {
        id: `backup_poll_${Date.now()}`,
        question: poll.question,
        options: poll.options.map((label, idx) => ({
          id: `bopt_${idx}`,
          label,
          voterIds: [],
        })),
      },
    });

    setProposedIds((prev) => (prev.includes(backup.event.id) ? prev : [...prev, backup.event.id]));
    toast.success(
      t(
        'Η πρόταση «Αλλαγή πλάνου» στάλθηκε για ψηφοφορία στην παρέα',
        'Plan B switch poll sent to your group chat',
      ),
    );
  };

  const proposeAllBackupsPoll = () => {
    if (!me || !myGroup) return;
    const conversationId = ensurePermittedConversation();
    if (!conversationId) return;

    const poll = formatPlanBComparisonPoll({
      originalTitle: event.title,
      backups,
      trigger,
      rainChance,
      formatWhen: (ev) => formatPlanWhen(ev.date, ev.time, language),
      isGreek,
    });

    sendRichMessage({
      conversationId,
      senderId: me.id,
      body: poll.body,
      type: 'poll',
      poll: {
        id: `planb_all_poll_${Date.now()}`,
        question: poll.question,
        options: poll.options.map((label, idx) => ({
          id: `pball_${idx}`,
          label,
          voterIds: [],
        })),
      },
    });

    setSentAllPoll(true);
    toast.success(
      t(
        'Η ψηφοφορία «Αλλαγή πλάνου» στάλθηκε στο chat της παρέας',
        '“Change of plan” poll sent to your group chat',
      ),
    );
  };

  const switchDirectly = (backup: BackupEventSuggestion) => {
    toast.success(
      t(
        `Εναλλαγή στο Πλάνο Β: ${backup.event.title}`,
        `Switched to Plan B: ${backup.event.title}`,
      ),
    );
    navigate(`/events/${backup.event.id}#conditions`);
  };

  const heading =
    trigger === 'cancelled'
      ? t('Αυτόματο Πλάνο Β (αντί της ακυρωμένης)', 'Instant Plan B (cancelled backup)')
      : trigger === 'weather'
        ? t('Αυτόματο Πλάνο Β λόγω καιρού', 'Automatic Plan B for weather')
        : t('Έτοιμο Πλάνο Β (κλειστοί χώροι)', 'Ready Plan B (indoor backups)');

  return (
    <div
      className={cn(
        'rounded-2xl border bg-surface-raised/88 p-3.5 shadow-soft backdrop-blur-md',
        trigger === 'cancelled'
          ? 'border-rose-500/35'
          : trigger === 'weather'
            ? 'border-amber-500/35'
            : 'border-border/80',
      )}
      data-backup-plan=""
      data-backup-trigger={trigger}
    >
      <div className="flex items-center justify-between gap-2">
        <div className="min-w-0 flex-1">
          <h3 className="flex items-center gap-1.5 text-xs font-semibold text-ink">
            <ShieldCheck
              className={cn(
                'h-3.5 w-3.5 shrink-0',
                trigger === 'cancelled'
                  ? 'text-rose-600 dark:text-rose-400'
                  : trigger === 'weather'
                    ? 'text-amber-600 dark:text-amber-400'
                    : 'text-accent',
              )}
              aria-hidden
            />
            <span className="truncate">{heading}</span>
          </h3>
          {!open && (
            <p className="mt-0.5 truncate text-2xs font-medium text-ink-muted">
              {t(
                `Κορυφαία εναλλακτική: ${backups[0].event.title}`,
                `Top backup: ${backups[0].event.title}`,
              )}
            </p>
          )}
        </div>

        <div className="flex shrink-0 items-center gap-1.5">
          {onCompareBackups && (open || urgent) && (
            <button
              type="button"
              onClick={() => onCompareBackups(backups, trigger, rainChance)}
              data-backup-compare-btn=""
              className={cn(
                'tap-area inline-flex min-h-7 shrink-0 items-center gap-1 whitespace-nowrap rounded-lg border px-2 text-2xs font-semibold transition-colors',
                urgent
                  ? 'border-accent/45 bg-accent-soft/60 text-accent-strong hover:bg-accent-soft'
                  : 'border-border bg-surface text-ink hover:border-accent/40 hover:text-accent-strong',
              )}
            >
              <Scale className="h-3 w-3 shrink-0" aria-hidden />
              {t('Σύγκριση', 'Compare')}
            </button>
          )}

          {!urgent && (
            <button
              type="button"
              onClick={() => setOpen((v) => !v)}
              aria-expanded={open}
              data-backup-toggle=""
              className="tap-area inline-flex min-h-7 shrink-0 items-center gap-1 whitespace-nowrap rounded-lg border border-border bg-surface px-2 text-2xs font-semibold text-ink-muted transition-colors hover:border-accent/40 hover:text-ink"
            >
              {open ? (
                <>
                  {t('Απόκρυψη', 'Hide')}
                  <ChevronUp className="h-3 w-3" aria-hidden />
                </>
              ) : (
                <>
                  {t(`Επιλογές (${backups.length})`, `Options (${backups.length})`)}
                  <ChevronDown className="h-3 w-3" aria-hidden />
                </>
              )}
            </button>
          )}
        </div>
      </div>

      {open && (
        <>
          <ul className="mt-2.5 divide-y divide-border/65">
            {backups.map((b, idx) => {
              const proposed = proposedIds.includes(b.event.id);
              const whenLabel = formatPlanWhen(b.event.date, b.event.time, language);
              const shortArea = (b.event.locationArea || t('Αθήνα', 'Athens')).replace(/,\s*(Athens|Αθήνα)$/i, '');
              const primaryUrgent = urgent && idx === 0 && !(myGroup && me);
              return (
                <li
                  key={b.event.id}
                  data-backup-option={b.event.id}
                  className="flex items-center justify-between gap-2.5 py-2 first:pt-0 last:pb-0"
                >
                  <div className="flex min-w-0 flex-1 items-center gap-2.5">
                    <div className="h-10 w-10 shrink-0 overflow-hidden rounded-xl border border-border/70 bg-surface">
                      <EventCoverImg event={b.event} alt="" className="h-full w-full object-cover" />
                    </div>
                    <div className="min-w-0 flex-1 space-y-0.5">
                      <p className="truncate text-xs font-bold leading-tight text-ink">
                        {b.event.title}
                      </p>
                      <p className="truncate text-2xs font-medium leading-tight text-ink-muted">
                        {whenLabel} · {shortArea}
                      </p>
                      <p className="truncate text-2xs font-semibold leading-tight text-emerald-700 dark:text-emerald-400">
                        {t(b.reasonEl, b.reasonEn)}
                      </p>
                    </div>
                  </div>

                  <div className="flex shrink-0 items-center gap-1.5">
                    {myGroup && me && (
                      <button
                        type="button"
                        onClick={() => proposeBackupToGroup(b)}
                        data-backup-propose={b.event.id}
                        className={cn(
                          'tap-area inline-flex min-h-8 items-center gap-1 whitespace-nowrap rounded-xl px-2.5 text-2xs font-semibold transition-colors',
                          proposed
                            ? 'border border-emerald-500/45 bg-emerald-500/12 text-emerald-700 dark:text-emerald-300'
                            : 'border border-border bg-surface text-ink hover:border-accent/45 hover:text-accent-strong',
                        )}
                      >
                        {proposed ? (
                          <>
                            <Check className="h-3 w-3 shrink-0" aria-hidden />
                            {t('Προτάθηκε', 'Proposed')}
                          </>
                        ) : (
                          <>
                            <Send className="h-3 w-3 shrink-0" aria-hidden />
                            {t('Πρόταση', 'Suggest')}
                          </>
                        )}
                      </button>
                    )}

                    <button
                      type="button"
                      onClick={() => switchDirectly(b)}
                      data-backup-switch={b.event.id}
                      className={cn(
                        'tap-area inline-flex min-h-8 items-center gap-1 whitespace-nowrap rounded-xl border px-2.5 text-2xs font-semibold transition-colors',
                        primaryUrgent
                          ? 'border-accent bg-accent text-accent-fg shadow-soft hover:bg-accent-strong'
                          : 'border-border bg-surface text-ink hover:border-accent/45 hover:text-accent-strong',
                      )}
                    >
                      {t('Επιλογή', 'Switch')}
                      <ArrowRight className="h-3 w-3 shrink-0" aria-hidden />
                    </button>
                  </div>
                </li>
              );
            })}
          </ul>

          {/* 1-Tap Group Poll for all top alternatives */}
          {myGroup && me && backups.length >= 2 && (
            <div className="mt-2.5 border-t border-border/75 pt-2.5">
              {sentAllPoll ? (
                <button
                  type="button"
                  onClick={() => navigate(`/chat/${myGroup.id}`)}
                  className="tap-area inline-flex min-h-8 w-full items-center justify-center gap-1.5 rounded-xl border border-emerald-500/45 bg-emerald-500/12 px-3 text-xs font-bold text-emerald-800 transition-colors hover:bg-emerald-500/20 dark:text-emerald-300"
                >
                  <MessageSquare className="h-3.5 w-3.5 shrink-0" aria-hidden />
                  {t('Η ψηφοφορία στάλθηκε · Άνοιγμα chat', 'Poll sent · Open group chat')}
                </button>
              ) : (
                <button
                  type="button"
                  onClick={proposeAllBackupsPoll}
                  data-backup-poll-all=""
                  className={cn(
                    'tap-area inline-flex min-h-8 w-full items-center justify-center gap-1.5 rounded-xl px-3 text-xs font-bold transition-colors',
                    urgent
                      ? 'bg-accent text-accent-fg shadow-soft hover:bg-accent-strong'
                      : 'border border-border bg-surface text-ink hover:border-accent/45 hover:text-accent-strong',
                  )}
                >
                  <Send className="h-3.5 w-3.5 shrink-0" aria-hidden />
                  {t('Ψηφοφορία «Αλλαγή πλάνου» στην παρέα', 'Send “Change of plan” poll to group')}
                </button>
              )}
            </div>
          )}
        </>
      )}
    </div>
  );
}

