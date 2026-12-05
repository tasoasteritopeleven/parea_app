import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { toast } from 'sonner';
import {
  ArrowUpRight,
  Check,
  ExternalLink,
  MessageSquare,
  Send,
  Vote,
} from 'lucide-react';
import { useStore } from '../../store';
import { useChatStore } from '../../store/chatStore';
import { useUIStore } from '../../store/uiStore';
import { useLanguage } from '../../lib/i18n';
import { cn } from '../../lib/utils';
import { canOpenConversation } from '../../lib/chatPermissions';
import { useForecast, useMyLocation, useTravelTime } from '../../hooks/useConditions';
import { getEventDateRange } from '../../lib/eventCalendarExport';
import {
  buildDatePollFromEvent,
  computeSmartRefSnapshot,
  encodeSmartRefToken,
} from '../../lib/smartLinks';
import type { Event, Group } from '../../types';
import type { ChatSmartRef } from '../../types/chat';
import { iconForSmartRefKind } from './SmartLinkPalette';

interface SmartRefMiniCardProps {
  smartRef: ChatSmartRef;
  onSendPoll?: (event: Event) => void;
  canForwardToGroup?: boolean;
  onBeforeNavigate?: () => void;
  className?: string;
}

const TONE_DOT = {
  good: 'bg-emerald-500',
  warn: 'bg-amber-500',
  bad: 'bg-rose-500',
  neutral: 'bg-accent',
} as const;

export function SmartRefMiniCard({
  smartRef,
  onSendPoll,
  canForwardToGroup = false,
  onBeforeNavigate,
  className,
}: SmartRefMiniCardProps) {
  const { t, language } = useLanguage();
  const isGreek = language === 'el';
  const navigate = useNavigate();

  const events = useStore((s) => s.events);
  const groups = useStore((s) => s.groups);
  const users = useStore((s) => s.users);
  const selfUser = useStore((s) => s.currentUser);
  const companyJoinRequests = useStore((s) => s.companyJoinRequests);
  const blockedUserIds = useStore((s) => s.blockedUserIds);

  const openConditionsDeepLink = useUIStore((s) => s.openConditionsDeepLink);
  const ensureConversation = useChatStore((s) => s.ensureEventGroupConversation);
  const sendRichMessage = useChatStore((s) => s.sendRichMessage);

  const primaryEvent = events.find((e) => e.id === smartRef.eventId) ?? null;
  const hasCoords =
    primaryEvent &&
    typeof primaryEvent.lat === 'number' &&
    typeof primaryEvent.lng === 'number';
  const coords = hasCoords ? { lat: primaryEvent.lat!, lng: primaryEvent.lng! } : null;
  const start = primaryEvent ? getEventDateRange(primaryEvent)?.start ?? null : null;

  const location = useMyLocation();
  const { forecast } = useForecast(coords?.lat, coords?.lng);
  const travel = useTravelTime(location.position, coords, start);

  const [groupPickerOpen, setGroupPickerOpen] = useState(false);
  const [forwardedGroupName, setForwardedGroupName] = useState<string | null>(null);

  const snapshot = computeSmartRefSnapshot({
    ref: smartRef,
    events,
    groups,
    users,
    selfUser,
    forecast,
    origin: location.position,
    travel,
    isGreek,
  });

  const Icon = iconForSmartRefKind(smartRef.kind);

  const handlePrimaryOpen = () => {
    if (snapshot.deepLinkTarget) {
      openConditionsDeepLink(snapshot.deepLinkTarget);
      return;
    }
    if (snapshot.navPath) {
      onBeforeNavigate?.();
      navigate(snapshot.navPath);
    }
  };

  const myActiveGroups = selfUser
    ? groups.filter((g) => g.status !== 'cancelled' && g.members.includes(selfUser.id))
    : [];

  const sendToGroup = (group: Group, asPoll = false) => {
    if (!selfUser) return;
    const groupEvent = events.find((e) => e.id === group.eventId) ?? primaryEvent;
    const displayGroupName = groupEvent?.title ?? group.meetingPoint ?? group.id;
    const convId = ensureConversation({
      groupId: group.id,
      eventId: group.eventId,
      title: displayGroupName,
      participantUserIds: group.members,
      meetingPoint: group.meetingPoint,
      selfUserId: selfUser.id,
    });
    const conv = useChatStore.getState().conversations.find((c) => c.id === convId);
    if (!conv) return;
    const perm = canOpenConversation(selfUser, conv, {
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

    if (asPoll && primaryEvent) {
      const built = buildDatePollFromEvent({
        event: primaryEvent,
        forecast,
        isGreek,
      });
      sendRichMessage({
        conversationId: convId,
        senderId: selfUser.id,
        body: built.body,
        type: 'poll',
        poll: built.poll,
        smartRefs: [smartRef],
      });
    } else {
      const token = encodeSmartRefToken(smartRef, isGreek);
      sendRichMessage({
        conversationId: convId,
        senderId: selfUser.id,
        body: token,
        type: 'text',
        smartRefs: [smartRef],
      });
    }

    setGroupPickerOpen(false);
    setForwardedGroupName(displayGroupName);
    toast.success(
      t(`Στάλθηκε στην παρέα «${displayGroupName}»`, `Sent to “${displayGroupName}”`),
      {
        action: {
          label: t('Άνοιγμα', 'Open'),
          onClick: () => navigate(`/chat/${group.id}`),
        },
      },
    );
  };

  const handleForwardClick = () => {
    if (!selfUser || myActiveGroups.length === 0) {
      toast.info(t('Δεν συμμετέχεις ακόμη σε κάποια ενεργή παρέα.', 'Join a group first to forward this card.'));
      return;
    }
    const matchingForEvent = smartRef.eventId
      ? myActiveGroups.filter((g) => g.eventId === smartRef.eventId)
      : [];
    if (matchingForEvent.length === 1) {
      sendToGroup(matchingForEvent[0], false);
      return;
    }
    if (myActiveGroups.length === 1) {
      sendToGroup(myActiveGroups[0], false);
      return;
    }
    setGroupPickerOpen((v) => !v);
  };

  return (
    <div
      className={cn(
        'mt-1.5 rounded-2xl border border-border bg-surface-raised p-3 text-left text-ink shadow-soft',
        className,
      )}
      data-smart-ref-card={smartRef.kind}
    >
      {/* Header: Title + Quiet 1-line subtitle (Zero pill clutter) */}
      <div className="flex items-start gap-2.5">
        <span className="mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-xl bg-surface text-accent">
          <Icon className="h-4 w-4" aria-hidden />
        </span>
        <div className="min-w-0 flex-1">
          <div className="flex items-center gap-1.5">
            <span className={cn('h-1.5 w-1.5 shrink-0 rounded-full', TONE_DOT[snapshot.accentTone])} aria-hidden />
            <p className="truncate text-xs font-bold text-ink">{snapshot.title}</p>
          </div>
          {snapshot.subtitle && (
            <p className="truncate text-2xs font-medium text-ink-muted">
              {snapshot.subtitle}
            </p>
          )}
        </div>
      </div>

      {/* Live Headline + Concise Bullets */}
      <div className="mt-2 space-y-1 border-t border-border/70 pt-2">
        <p className="text-xs font-extrabold tabular-nums text-ink">
          {snapshot.headline}
        </p>
        {snapshot.bullets.slice(0, 3).map((b, idx) => (
          <p key={idx} className="text-2xs leading-snug text-ink-muted tabular-nums">
            {b}
          </p>
        ))}
      </div>

      {/* Action Buttons (>= 40px touch height, clean single-line controls) */}
      <div className="mt-2.5 flex flex-wrap items-center gap-1.5">
        <button
          type="button"
          onClick={handlePrimaryOpen}
          className="inline-flex min-h-9 items-center gap-1 whitespace-nowrap rounded-xl bg-accent px-3 text-2xs font-bold text-accent-fg shadow-soft transition-colors hover:bg-accent-strong"
        >
          <span>{snapshot.primaryActionLabel}</span>
          <ArrowUpRight className="h-3.5 w-3.5 shrink-0" aria-hidden />
        </button>

        {snapshot.secondaryAction?.type === 'maps' && snapshot.secondaryAction.href && (
          <a
            href={snapshot.secondaryAction.href}
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex min-h-9 items-center gap-1 whitespace-nowrap rounded-xl border border-border bg-surface px-2.5 text-2xs font-semibold text-ink hover:border-accent/50"
          >
            <span>{snapshot.secondaryAction.label}</span>
            <ExternalLink className="h-3 w-3 opacity-70" aria-hidden />
          </a>
        )}

        {snapshot.secondaryAction?.type === 'create_poll' && primaryEvent && onSendPoll && (
          <button
            type="button"
            onClick={() => onSendPoll(primaryEvent)}
            className="inline-flex min-h-9 items-center gap-1 whitespace-nowrap rounded-xl border border-border bg-surface px-2.5 text-2xs font-semibold text-ink hover:border-accent/50"
          >
            <Vote className="h-3.5 w-3.5 text-accent" aria-hidden />
            <span>{snapshot.secondaryAction.label}</span>
          </button>
        )}

        {canForwardToGroup && myActiveGroups.length > 0 && (
          <button
            type="button"
            onClick={handleForwardClick}
            className="inline-flex min-h-9 items-center gap-1 whitespace-nowrap rounded-xl border border-border bg-surface px-2.5 text-2xs font-semibold text-ink hover:border-accent/50"
          >
            {forwardedGroupName ? (
              <>
                <Check className="h-3.5 w-3.5 text-emerald-600" aria-hidden />
                <span>{t('Στάλθηκε', 'Sent')}</span>
              </>
            ) : (
              <>
                <Send className="h-3.5 w-3.5 text-accent" aria-hidden />
                <span>{t('Αποστολή στην παρέα', 'Send to group')}</span>
              </>
            )}
          </button>
        )}
      </div>

      {/* Inline Group Forward Chooser when user has multiple groups */}
      {canForwardToGroup && groupPickerOpen && myActiveGroups.length > 0 && (
        <div className="mt-2 space-y-1 rounded-xl border border-border bg-surface p-2">
          <p className="text-2xs font-semibold text-ink-muted">
            {t('Διάλεξε παρέα για αποστολή:', 'Choose a group chat:')}
          </p>
          <div className="max-h-32 space-y-1 overflow-y-auto">
            {myActiveGroups.map((g) => {
              const gEvent = events.find((e) => e.id === g.eventId);
              const gLabel = gEvent?.title ?? g.meetingPoint ?? g.id;
              return (
                <div key={g.id} className="flex items-center justify-between gap-1.5 rounded-lg px-2 py-1 hover:bg-surface-raised">
                  <button
                    type="button"
                    onClick={() => sendToGroup(g, false)}
                    className="flex min-h-8 min-w-0 flex-1 items-center gap-1.5 text-left text-xs font-semibold text-ink"
                  >
                    <MessageSquare className="h-3.5 w-3.5 shrink-0 text-accent" aria-hidden />
                    <span className="truncate">{gLabel}</span>
                  </button>
                  {smartRef.kind === 'conditions_dates' && primaryEvent && (
                    <button
                      type="button"
                      onClick={() => sendToGroup(g, true)}
                      className="inline-flex min-h-7 shrink-0 items-center gap-1 rounded-lg border border-border bg-surface-raised px-2 text-2xs font-bold text-accent-strong hover:border-accent"
                    >
                      <Vote className="h-3 w-3" aria-hidden />
                      {t('Ως Poll', 'As Poll')}
                    </button>
                  )}
                </div>
              );
            })}
          </div>
        </div>
      )}
    </div>
  );
}
