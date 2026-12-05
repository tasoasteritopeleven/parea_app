import { useEffect, useMemo, useState } from 'react';
import { toast } from 'sonner';
import {
  Bell,
  BellRing,
  Check,
  ClipboardCheck,
  Lightbulb,
  Plus,
  Send,
  Users,
  X,
} from 'lucide-react';
import { useStore } from '../../store';
import { useChatStore } from '../../store/chatStore';
import { useLanguage } from '../../lib/i18n';
import { cn } from '../../lib/utils';
import { canOpenConversation } from '../../lib/chatPermissions';
import {
  buildEventChecklist,
  formatGroupChecklistChatMessage,
  loadEventChecklistState,
  saveEventChecklistState,
  type ChecklistItem,
  type ChecklistScope,
  type PersistedEventChecklist,
} from '../../lib/conditions/checklist';
import type { ExtendedTip } from '../../lib/conditions/readiness';
import type { EventSetting } from '../../lib/conditions/setting';
import type { WeatherHour } from '../../lib/conditions/weather';
import type { Event, Group, User } from '../../types';
import type { CompanyJoinRequest } from '../../types/companyRequest';

const hm = (d: Date) =>
  `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;

interface PreEventChecklistCardProps {
  event: Event;
  setting: EventSetting;
  hour: WeatherHour | null;
  start: Date | null;
  weatherTips?: ExtendedTip[];
  myGroup?: Group;
  me: User | null;
  groups: Group[];
  companyJoinRequests: CompanyJoinRequest[];
  blockedUserIds: string[];
}

/**
 * Interactive, persisted pre-event checklist with 1-tap reminder scheduling
 * and group item splitting («Ποιος φέρνει τι;») synced directly to group chat.
 */
export function PreEventChecklistCard({
  event,
  setting,
  hour,
  start,
  weatherTips = [],
  myGroup,
  me,
  groups,
  companyJoinRequests,
  blockedUserIds,
}: PreEventChecklistCardProps) {
  const { t, language } = useLanguage();
  const isGreek = language === 'el';
  const addNotification = useStore((s) => s.addNotification);
  const ensureConversation = useChatStore((s) => s.ensureEventGroupConversation);
  const sendRichMessage = useChatStore((s) => s.sendRichMessage);

  const [state, setState] = useState<PersistedEventChecklist>(() =>
    loadEventChecklistState(event.id),
  );
  const [adding, setAdding] = useState(false);
  const [draftLabel, setDraftLabel] = useState('');
  const [draftScope, setDraftScope] = useState<ChecklistScope>('personal');
  const [sharedJustNow, setSharedJustNow] = useState(false);

  useEffect(() => {
    setState(loadEventChecklistState(event.id));
    setAdding(false);
    setDraftLabel('');
    setSharedJustNow(false);
  }, [event.id]);

  const updateState = (updater: (prev: PersistedEventChecklist) => PersistedEventChecklist) => {
    setState((prev) => {
      const next = updater(prev);
      saveEventChecklistState(event.id, next);
      return next;
    });
  };

  const items = useMemo(
    () => buildEventChecklist(event, setting, hour, state.customItems),
    [event, setting, hour, state.customItems],
  );

  const checkedSet = useMemo(() => new Set(state.checkedIds), [state.checkedIds]);
  const claimedSet = useMemo(() => new Set(state.claimedByMeIds), [state.claimedByMeIds]);

  const personalItems = useMemo(() => items.filter((i) => i.scope === 'personal'), [items]);
  const groupItems = useMemo(() => items.filter((i) => i.scope === 'group'), [items]);

  const checkedCount = useMemo(
    () => items.filter((i) => checkedSet.has(i.id)).length,
    [items, checkedSet],
  );
  const progressPct = items.length > 0 ? Math.round((checkedCount / items.length) * 100) : 0;

  const reminderActive = state.reminderLeadMinutes !== null;
  const reminderClock = useMemo(() => {
    if (!start) return null;
    const lead = state.reminderLeadMinutes ?? 120;
    return hm(new Date(start.getTime() - lead * 60_000));
  }, [start, state.reminderLeadMinutes]);

  // Filter out weather tips that already appear verbatim as checklist items (like rain/umbrella)
  const extraContextTips = useMemo(
    () =>
      weatherTips.filter(
        (tip) => !['rain', 'umbrella', 'jacket', 'cold', 'heat'].includes(tip.id),
      ),
    [weatherTips],
  );

  const toggleChecked = (id: string) => {
    updateState((prev) => ({
      ...prev,
      checkedIds: prev.checkedIds.includes(id)
        ? prev.checkedIds.filter((x) => x !== id)
        : [...prev.checkedIds, id],
    }));
  };

  const toggleClaimed = (id: string) => {
    updateState((prev) => {
      const alreadyClaimed = prev.claimedByMeIds.includes(id);
      return {
        ...prev,
        claimedByMeIds: alreadyClaimed
          ? prev.claimedByMeIds.filter((x) => x !== id)
          : [...prev.claimedByMeIds, id],
      };
    });
  };

  const handleAddCustom = (e: React.FormEvent) => {
    e.preventDefault();
    const cleaned = draftLabel.trim();
    if (!cleaned) return;
    const newItem: ChecklistItem = {
      id: `custom_${Date.now()}`,
      el: cleaned,
      en: cleaned,
      scope: draftScope,
      custom: true,
    };
    updateState((prev) => ({
      ...prev,
      customItems: [...prev.customItems, newItem],
    }));
    setDraftLabel('');
    setAdding(false);
  };

  const removeCustom = (id: string) => {
    updateState((prev) => ({
      ...prev,
      customItems: prev.customItems.filter((x) => x.id !== id),
      checkedIds: prev.checkedIds.filter((x) => x !== id),
      claimedByMeIds: prev.claimedByMeIds.filter((x) => x !== id),
    }));
  };

  const toggleReminder = () => {
    if (reminderActive) {
      updateState((prev) => ({ ...prev, reminderLeadMinutes: null }));
      toast(t('Η υπενθύμιση απενεργοποιήθηκε', 'Reminder turned off'));
      return;
    }
    const leadMinutes = 120;
    const remindTime = start ? hm(new Date(start.getTime() - leadMinutes * 60_000)) : null;
    updateState((prev) => ({ ...prev, reminderLeadMinutes: leadMinutes }));

    const pendingItems = items.filter((i) => !checkedSet.has(i.id)).slice(0, 3);
    const previewEl = pendingItems.map((i) => i.el).join(', ');
    const previewEn = pendingItems.map((i) => i.en).join(', ');

    addNotification({
      id: `prep_reminder_${event.id}_${Date.now()}`,
      type: 'reminder',
      messageGr: remindTime
        ? `Υπενθύμιση προετοιμασίας (${remindTime}) για «${event.title}»${previewEl ? `: ${previewEl}` : ''}`
        : `Υπενθύμιση προετοιμασίας για «${event.title}»${previewEl ? `: ${previewEl}` : ''}`,
      messageEn: remindTime
        ? `Prep reminder (${remindTime}) for “${event.title}”${previewEn ? `: ${previewEn}` : ''}`
        : `Prep reminder for “${event.title}”${previewEn ? `: ${previewEn}` : ''}`,
      timeGr: remindTime ? `2 ώρες πριν (${remindTime})` : '2 ώρες πριν',
      timeEn: remindTime ? `2h before (${remindTime})` : '2h before',
      color: 'bg-cyan-100 text-cyan-600',
      eventId: event.id,
      forUserId: me?.id,
      read: false,
    });

    toast.success(
      remindTime
        ? t(
            `Υπενθύμιση ενεργή για τις ${remindTime} (2 ώρες πριν)`,
            `Reminder set for ${remindTime} (2h before)`,
          )
        : t('Η υπενθύμιση προετοιμασίας ενεργοποιήθηκε', 'Prep reminder enabled'),
    );
  };

  const shareWithGroup = () => {
    if (!me || !myGroup) return;
    const conversationId = ensureConversation({
      groupId: myGroup.id,
      eventId: event.id,
      title: event.title,
      participantUserIds: myGroup.members,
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

    const formatted = formatGroupChecklistChatMessage({
      eventTitle: event.title,
      items,
      claimedByMeIds: state.claimedByMeIds,
      myName: me.name.split(' ')[0] || me.name,
      isGreek,
    });

    sendRichMessage({
      conversationId,
      senderId: me.id,
      body: formatted.body,
      type: formatted.pollOptions.length >= 2 ? 'poll' : 'text',
      poll:
        formatted.pollOptions.length >= 2
          ? {
              id: `prep_poll_${Date.now()}`,
              question: formatted.pollQuestion,
              options: formatted.pollOptions.map((label, idx) => ({
                id: `prep_opt_${idx}`,
                label,
                voterIds: [],
              })),
            }
          : undefined,
    });

    setSharedJustNow(true);
    toast.success(
      t(
        'Η λίστα στάλθηκε στο chat της παρέας για μοίρασμα',
        'Checklist shared to your group chat',
      ),
    );
  };

  const renderRow = (item: ChecklistItem) => {
    const checked = checkedSet.has(item.id);
    const claimed = claimedSet.has(item.id);

    return (
      <li key={item.id} className="flex items-center justify-between gap-2 py-1">
        <button
          type="button"
          role="checkbox"
          aria-checked={checked}
          onClick={() => toggleChecked(item.id)}
          className="tap-area group flex min-h-8 min-w-0 flex-1 items-center gap-2.5 text-left"
        >
          <span
            className={cn(
              'flex h-4 w-4 shrink-0 items-center justify-center rounded-md border transition-colors',
              checked
                ? 'border-emerald-500 bg-emerald-500 text-white'
                : 'border-border-strong bg-surface group-hover:border-accent',
            )}
            aria-hidden
          >
            {checked && <Check className="h-3 w-3 stroke-[2.75]" />}
          </span>
          <span
            className={cn(
              'truncate text-xs font-medium leading-snug transition-colors',
              checked ? 'text-ink-muted line-through' : 'text-ink',
            )}
          >
            {t(item.el, item.en)}
          </span>
        </button>

        <div className="flex shrink-0 items-center gap-1">
          {item.scope === 'group' && (
            <button
              type="button"
              aria-pressed={claimed}
              onClick={() => toggleClaimed(item.id)}
              className={cn(
                'tap-area inline-flex min-h-7 shrink-0 items-center gap-1 whitespace-nowrap rounded-lg border px-2 text-2xs font-semibold transition-colors',
                claimed
                  ? 'border-emerald-500/45 bg-emerald-500/12 text-emerald-700 dark:text-emerald-300'
                  : 'border-border bg-surface text-ink-muted hover:border-accent/45 hover:text-ink',
              )}
            >
              {claimed ? (
                <>
                  <Check className="h-3 w-3 shrink-0" aria-hidden />
                  {t('Το φέρνω', 'Bringing')}
                </>
              ) : (
                t('Το φέρνω εγώ', "I'll bring")
              )}
            </button>
          )}
          {item.custom && (
            <button
              type="button"
              onClick={() => removeCustom(item.id)}
              aria-label={t(`Αφαίρεση ${item.el}`, `Remove ${item.en}`)}
              className="tap-area flex h-7 w-7 items-center justify-center rounded-lg text-ink-muted transition-colors hover:bg-surface hover:text-ink"
            >
              <X className="h-3.5 w-3.5" aria-hidden />
            </button>
          )}
        </div>
      </li>
    );
  };

  return (
    <div
      className="space-y-2.5 rounded-2xl border border-border/80 bg-surface-raised/88 p-3.5 shadow-soft backdrop-blur-md"
      data-pre-event-checklist=""
    >
      {/* Header: Title + Quiet Progress + 1-Tap Reminder */}
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex min-w-0 items-center gap-1.5">
          <ClipboardCheck className="h-3.5 w-3.5 shrink-0 text-accent" aria-hidden />
          <h3 className="text-xs font-semibold text-ink">
            {t('Λίστα προετοιμασίας', 'Prep checklist')}
          </h3>
          <span className="text-2xs font-semibold tabular-nums text-ink-muted" aria-live="polite">
            · {checkedCount}/{items.length}
          </span>
        </div>

        <button
          type="button"
          aria-pressed={reminderActive}
          onClick={toggleReminder}
          data-checklist-reminder=""
          className={cn(
            'tap-area inline-flex min-h-7 shrink-0 items-center gap-1 whitespace-nowrap rounded-lg border px-2 text-2xs font-semibold transition-colors',
            reminderActive
              ? 'border-accent/50 bg-accent-soft text-accent-strong'
              : 'border-border bg-surface text-ink-muted hover:border-accent/40 hover:text-ink',
          )}
        >
          {reminderActive ? (
            <>
              <BellRing className="h-3 w-3 shrink-0" aria-hidden />
              {reminderClock
                ? t(`Υπενθύμιση ${reminderClock}`, `Reminder ${reminderClock}`)
                : t('Υπενθύμιση ενεργή', 'Reminder on')}
            </>
          ) : (
            <>
              <Bell className="h-3 w-3 shrink-0" aria-hidden />
              {t('Υπενθύμιση', 'Remind me')}
            </>
          )}
        </button>
      </div>

      {/* Slim progress indicator */}
      {items.length > 0 && (
        <div className="h-1 w-full overflow-hidden rounded-full bg-surface" aria-hidden>
          <div
            className="h-full rounded-full bg-accent transition-all duration-300"
            style={{ width: `${progressPct}%` }}
          />
        </div>
      )}

      {/* Personal gear items */}
      {personalItems.length > 0 && (
        <ul className="divide-y divide-border/55">{personalItems.map(renderRow)}</ul>
      )}

      {/* Shareable group items («Ποιος φέρνει τι;») */}
      {groupItems.length > 0 && (
        <div className={cn(personalItems.length > 0 && 'border-t border-border/75 pt-2')}>
          <p className="mb-1 flex items-center gap-1.5 text-2xs font-semibold text-ink-muted">
            <Users className="h-3 w-3 shrink-0 text-accent" aria-hidden />
            {t('Για την παρέα — ποιος φέρνει τι;', 'For the group — who brings what?')}
          </p>
          <ul className="divide-y divide-border/55">{groupItems.map(renderRow)}</ul>
        </div>
      )}

      {/* Inline custom item form or quiet + Add trigger */}
      <div className="border-t border-border/65 pt-2">
        {adding ? (
          <form onSubmit={handleAddCustom} className="space-y-2">
            <div className="flex items-center gap-1.5">
              <input
                type="text"
                value={draftLabel}
                onChange={(e) => setDraftLabel(e.target.value)}
                placeholder={t('π.χ. Φακός, κουβέρτα, σνακ…', 'e.g. Flashlight, blanket, snacks…')}
                maxLength={60}
                className="min-h-8 min-w-0 flex-1 rounded-xl border border-border bg-surface px-2.5 text-xs text-ink placeholder:text-ink-muted focus:border-accent focus:outline-none"
              />
              <button
                type="submit"
                disabled={!draftLabel.trim()}
                className="tap-area inline-flex min-h-8 shrink-0 items-center rounded-xl bg-accent px-3 text-xs font-semibold text-accent-fg transition-colors hover:bg-accent-strong disabled:opacity-50"
              >
                {t('Προσθήκη', 'Add')}
              </button>
              <button
                type="button"
                onClick={() => {
                  setAdding(false);
                  setDraftLabel('');
                }}
                aria-label={t('Ακύρωση', 'Cancel')}
                className="tap-area flex h-8 w-8 shrink-0 items-center justify-center rounded-xl border border-border bg-surface text-ink-muted hover:text-ink"
              >
                <X className="h-3.5 w-3.5" aria-hidden />
              </button>
            </div>
            <div className="flex items-center gap-1.5 text-2xs">
              <span className="font-medium text-ink-muted">{t('Τύπος:', 'Scope:')}</span>
              {(['personal', 'group'] as const).map((sc) => (
                <button
                  key={sc}
                  type="button"
                  onClick={() => setDraftScope(sc)}
                  aria-pressed={draftScope === sc}
                  className={cn(
                    'tap-area inline-flex min-h-7 items-center rounded-lg border px-2 font-semibold transition-colors',
                    draftScope === sc
                      ? 'border-accent bg-accent-soft text-accent-strong'
                      : 'border-border bg-surface text-ink-muted hover:text-ink',
                  )}
                >
                  {sc === 'personal' ? t('Προσωπικό', 'Personal') : t('Για την παρέα', 'Shared group')}
                </button>
              ))}
            </div>
          </form>
        ) : (
          <div className="flex flex-wrap items-center justify-between gap-2">
            <button
              type="button"
              onClick={() => setAdding(true)}
              className="tap-area inline-flex min-h-7 items-center gap-1 text-2xs font-semibold text-ink-muted transition-colors hover:text-ink"
            >
              <Plus className="h-3.5 w-3.5 text-accent" aria-hidden />
              {t('Προσθήκη αντικειμένου', 'Add item')}
            </button>

            {myGroup && me && items.length > 0 && (
              <button
                type="button"
                onClick={shareWithGroup}
                data-checklist-share=""
                className={cn(
                  'tap-area inline-flex min-h-8 items-center gap-1.5 whitespace-nowrap rounded-xl px-3 text-xs font-semibold transition-colors',
                  sharedJustNow
                    ? 'border border-emerald-500/40 bg-emerald-500/12 text-emerald-700 dark:text-emerald-300'
                    : 'bg-accent text-accent-fg shadow-soft hover:bg-accent-strong',
                )}
              >
                {sharedJustNow ? (
                  <>
                    <Check className="h-3.5 w-3.5 shrink-0" aria-hidden />
                    {t('Στάλθηκε στην παρέα', 'Shared to group')}
                  </>
                ) : (
                  <>
                    <Send className="h-3 w-3 shrink-0" aria-hidden />
                    {t('Μοίρασμα στην παρέα', 'Share with group')}
                  </>
                )}
              </button>
            )}
          </div>
        )}
      </div>

      {/* Contextual weather/timing reminders not already in checklist */}
      {extraContextTips.length > 0 && (
        <ul className="space-y-1 border-t border-border/65 pt-2">
          {extraContextTips.map((tip) => (
            <li
              key={tip.id}
              className="flex items-start gap-1.5 text-2xs font-medium leading-snug text-ink-muted"
            >
              <Lightbulb className="mt-0.5 h-3 w-3 shrink-0 text-amber-600 dark:text-amber-400" aria-hidden />
              <span>{t(tip.el, tip.en)}</span>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
