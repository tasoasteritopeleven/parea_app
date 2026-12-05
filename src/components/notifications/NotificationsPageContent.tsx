import React, { useState, useMemo } from 'react';
import { CloudSun, Bell, Calendar, MessageCircle, Users, CheckCircle2, Trash2, BellOff, PartyPopper, Shield, Star, ChevronDown } from 'lucide-react';
import { useNavigate } from 'react-router-dom';
import { useStore } from '../../store';
import type { AppNotification } from '../../data/mockNotifications';
import { useLanguage } from '../../lib/i18n';
import { countNoun } from '../../lib/plural';
import { cn } from '../../lib/utils';
import { EmptyState } from '../common/EmptyState';
import { ListViewSkeleton } from '../common/Skeleton';
import { ResourceStateGate } from '../common/ResourceStateGate';
import { useNotificationsResource } from '../../hooks/useEventsQuery';
import { usePageContrast } from '../../hooks/usePageContrast';
import { toast } from 'sonner';
import { APP_TYPO } from '../../lib/typographyTokens';
import { usePublishPageSnapshot } from '../../hooks/usePublishPageSnapshot';
import { useWallStore } from '../../store/wallStore';
import { notificationsForUser } from '../../lib/notificationsUtil';
import { type NotificationDigestWindow } from '../../lib/notificationDigest';
import { usePendingFeedbackEvents } from '../../hooks/useHomePendingFeedback';
import { WallActivityPanel } from '../wall/WallActivityPanel';
import { useWallUnreadCount } from '../../hooks/useWallUnreadCount';

type TabFilter = 'all' | 'unread' | 'matches' | 'messages' | 'system';

const iconMap: Record<string, React.ElementType> = {
  match: Users,
  message: MessageCircle,
  reminder: Calendar,
  system: CheckCircle2,
  achievement: CheckCircle2,
  buddy_seek: Users,
  group: PartyPopper,
  safety: Shield,
  feedback: Star,
  conditions: CloudSun,
};

function notifMessage(notif: AppNotification, t: (el: string, en: string) => string) {
  return t(notif.messageGr ?? '', notif.messageEn ?? '');
}

function notifTime(notif: AppNotification, t: (el: string, en: string) => string) {
  return t(notif.timeGr ?? '', notif.timeEn ?? '');
}

export default function NotificationsPageContent() {
  const { t, tu } = useLanguage();
  const navigate = useNavigate();
  const a = usePageContrast();

  const { notifications: rawNotifications, isLoading, isError, refetch } = useNotificationsResource();
  const pendingFeedbackEvents = usePendingFeedbackEvents();
  const pendingFeedbackIds = useMemo(
    () => new Set(pendingFeedbackEvents.map((e) => e.id)),
    [pendingFeedbackEvents],
  );
  const currentUserId = useStore((s) => s.currentUser?.id ?? null);
  const notifications = useMemo(
    () => notificationsForUser(rawNotifications, currentUserId),
    [rawNotifications, currentUserId],
  );
  const markNotificationRead = useStore((s) => s.markNotificationRead);
  const socialOn = useStore((s) => s.userSettings.notificationPrefs.social !== false);
  const digest = useStore((s) => s.userSettings.notificationPrefs.digest ?? 'morning');
  const updateUserSettings = useStore((s) => s.updateUserSettings);
  const markAllNotificationsRead = useStore((s) => s.markAllNotificationsRead);
  const dismissNotification = useStore((s) => s.dismissNotification);
  const addNotification = useStore((s) => s.addNotification);
  const markWallActivityRead = useWallStore((s) => s.markActivityRead);

  const [activeTab, setActiveTab] = useState<TabFilter>('all');

  const tabs: { key: TabFilter; label: string }[] = [
    { key: 'all', label: t('Όλα', 'All') },
    { key: 'unread', label: t('Μη αναγνωσμένα', 'Unread') },
    { key: 'matches', label: t('Ταιριάσματα', 'Matches') },
    { key: 'messages', label: t('Μηνύματα', 'Messages') },
    { key: 'system', label: t('Σύστημα', 'System') },
  ];

  const visibleNotifs = useMemo(() => {
    let filtered = [...notifications];
    if (activeTab === 'unread') filtered = filtered.filter((n) => !n.read);
    else if (activeTab === 'matches')
      filtered = filtered.filter(
        (n) =>
          n.type === 'match' ||
          n.type === 'achievement' ||
          n.type === 'buddy_seek' ||
          n.type === 'group' ||
          n.type === 'feedback',
      );
    else if (activeTab === 'messages') filtered = filtered.filter((n) => n.type === 'message');
    else if (activeTab === 'system')
      filtered = filtered.filter((n) => n.type === 'system' || n.type === 'reminder' || n.type === 'safety' || n.type === 'conditions');
    if (pendingFeedbackIds.size === 0) return filtered;
    return filtered.slice().sort((a, b) => {
      const ap = a.type === 'feedback' && a.eventId && pendingFeedbackIds.has(a.eventId) ? 0 : 1;
      const bp = b.type === 'feedback' && b.eventId && pendingFeedbackIds.has(b.eventId) ? 0 : 1;
      return ap - bp;
    });
  }, [notifications, activeTab, pendingFeedbackIds]);

  const unreadCount = notifications.filter((n) => !n.read).length;
  // The bell counts wall activity too: the page says the same number and where it comes from.
  const wallUnread = useWallUnreadCount();
  const totalUnread = unreadCount + wallUnread;
  const todayNotifs = visibleNotifs.filter((n) => !n.read);
  const earlierNotifs = visibleNotifs.filter((n) => n.read);
  const [earlierLimit, setEarlierLimit] = useState(12);

  const setDigest = (next: NotificationDigestWindow) => {
    updateUserSettings({
      notificationPrefs: {
        ...useStore.getState().userSettings.notificationPrefs,
        digest: next,
      },
    });
  };

  const handleMarkAllRead = () => {
    markAllNotificationsRead();
    markWallActivityRead();
  };

  const handleDismiss = (id: string) => {
    const snapshot = notifications.find((n) => n.id === id);
    dismissNotification(id);
    toast.info(t('Η ειδοποίηση αποκρύφθηκε', 'Notification dismissed'), {
      action: {
        label: t('Αναίρεση', 'Undo'),
        onClick: () => {
          if (snapshot) addNotification({ ...(snapshot as AppNotification & Record<string, unknown>) });
        },
      },
    });
  };

  const pathForNotif = (notif: AppNotification) => {
    // Match with a real group deep-links Our night; otherwise My plans.
    if (notif.type === 'match') return notif.groupId ? `/night/${notif.groupId}` : '/plans';
    // Event invites (and similar reminders) prefer night → event → plans.
    // Weather, trip and new-date alerts open the event's «Πριν πας» card.
    if (notif.type === 'conditions') return notif.eventId ? `/events/${notif.eventId}#conditions` : '/plans';
    if (notif.type === 'reminder') {
      if (notif.groupId) return `/night/${notif.groupId}`;
      if (notif.eventId) return `/events/${notif.eventId}`;
      return '/plans';
    }
    // Group-scoped messages (announcements) belong on Our night, not the DMs inbox.
    if (notif.type === 'message') return notif.groupId ? `/night/${notif.groupId}` : '/chats';
    if (notif.type === 'achievement') return '/achievements';
    if (notif.type === 'buddy_seek') return notif.groupId ? `/night/${notif.groupId}` : '/buddy-seek';
    // Cancelled-event rows clear groupId so leavers land on plans, not a locked night.
    if (notif.type === 'group') return notif.groupId ? `/night/${notif.groupId}` : '/plans';
    // SOS / safety shield with a group → group chat map; else Trust Center.
    if (notif.type === 'safety') return notif.groupId ? `/chat/${notif.groupId}` : '/trust';
    // Incoming connection *requests* → Connections; accept/wall loops → Wall; else trust.
    if (notif.type === 'system') {
      const requestish =
        /αίτημα σύνδεσης|connection request/i.test(notif.messageGr ?? '') ||
        /connection request/i.test(notif.messageEn ?? '');
      if (requestish) return '/connections';
      const wallish =
        /τοίχο|wall|σύνδεση|connection/i.test(notif.messageGr ?? '') ||
        /wall|connection/i.test(notif.messageEn ?? '');
      return wallish ? '/wall' : '/trust';
    }
    if (notif.type === 'feedback') return notif.eventId ? `/history/feedback/${notif.eventId}` : '/history';
    return '/notifications';
  };

  const handleNotifClick = (notif: AppNotification) => {
    if (!notif.read) markNotificationRead(notif.id);
    navigate(pathForNotif(notif));
  };

  const getIconColor = (type: string, read: boolean, color?: string) => {
    if (color && !read) return color;
    if (read && a.isDark) return 'bg-gray-700/30 text-gray-500';
    if (read) return 'bg-gray-100 text-gray-500';
    switch (type) {
      case 'match':
        return 'bg-emerald-100 text-emerald-600';
      case 'buddy_seek':
        return 'bg-cyan-100 text-cyan-700';
      case 'message':
        return a.isDark ? 'bg-cyan-900/30 text-cyan-400' : 'bg-cyan-100 text-cyan-600';
      case 'achievement':
        return 'bg-purple-100 text-purple-600';
      case 'reminder':
      case 'conditions':
        return a.isDark ? 'bg-amber-900/30 text-amber-400' : 'bg-amber-100 text-amber-600';
      case 'group':
        return a.isDark ? 'bg-cyan-900/30 text-cyan-400' : 'bg-cyan-100 text-cyan-700';
      case 'safety':
        return a.isDark ? 'bg-rose-900/30 text-rose-400' : 'bg-rose-100 text-rose-600';
      case 'feedback':
        return a.isDark ? 'bg-amber-900/30 text-amber-400' : 'bg-amber-100 text-amber-600';
      default:
        return a.isDark ? 'bg-gray-700/30 text-gray-400' : 'bg-gray-100 text-gray-600';
    }
  };

  const renderNotifRow = (notif: AppNotification, isUnread: boolean) => {
    const Icon = iconMap[notif.type] || Bell;
    const isPendingFeedback =
      notif.type === 'feedback' && Boolean(notif.eventId) && pendingFeedbackIds.has(notif.eventId as string);
    const iconColor = notif.color && isUnread ? notif.color : getIconColor(notif.type, !isUnread, notif.color);

    return (
      <article
        key={notif.id}
        className={cn(
          'flex gap-3.5 p-3.5 rounded-xl border transition-all group',
          isUnread ? a.unreadBg : a.readBg,
          isPendingFeedback &&
            (a.isDark ? 'border-amber-500/40 bg-amber-950/25' : 'border-amber-200 bg-amber-50/70'),
          'hover:shadow-soft',
        )}
      >
        <button
          type="button"
          onClick={() => handleNotifClick(notif)}
          className="flex flex-1 min-w-0 gap-3.5 text-left rounded-lg focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-cyan-500"
        >
          <div
            className={cn(
              'w-9 h-9 rounded-full flex items-center justify-center shrink-0',
              isPendingFeedback
                ? a.isDark
                  ? 'bg-amber-900/50 text-amber-300'
                  : 'bg-amber-200 text-amber-800'
                : iconColor,
            )}
          >
            <Icon className="w-4 h-4" aria-hidden />
          </div>
          <div className="flex-1 min-w-0">
            <p
              className={cn(
                'text-sm leading-relaxed',
                isUnread || isPendingFeedback ? cn('font-medium', a.head) : a.sub,
              )}
            >
              {notifMessage(notif, t)}
            </p>
            <span className={cn('text-2xs font-bold tracking-wide mt-1 block', a.muted)}>
              {notifTime(notif, t)}
            </span>
          </div>
        </button>
        <div className="flex items-center gap-1.5 shrink-0 self-start">
          {isUnread && <span className={cn('w-2 h-2 rounded-full', a.dot)} aria-hidden />}
          {!isPendingFeedback && (
            <button
              type="button"
              onClick={() => handleDismiss(notif.id)}
              className={cn(
                'opacity-0 group-hover:opacity-100 group-focus-within:opacity-100 focus-visible:opacity-100 p-1.5 min-h-9 min-w-9 flex items-center justify-center rounded-lg transition-all',
                a.isDark ? 'hover:bg-gray-700/40 text-gray-500' : 'hover:bg-gray-100 text-gray-400',
              )}
              title={t('Απόρριψη', 'Dismiss')}
              aria-label={t('Απόρριψη ειδοποίησης', 'Dismiss notification')}
            >
              <Trash2 className="w-3 h-3" aria-hidden />
            </button>
          )}
        </div>
      </article>
    );
  };

  usePublishPageSnapshot({
    titleEl: 'Ειδοποιήσεις',
    titleEn: 'Notifications',
    state: activeTab,
    summaryEl: `${unreadCount} μη αναγνωσμένες`,
    summaryEn: `${unreadCount} unread`,
    visibleIds: visibleNotifs.slice(0, 8).map((n) => n.id),
  });

  return (
    <div className="mx-auto max-w-full space-y-4 animate-in slide-in-from-bottom-4 duration-500 fade-in">
      <div className="flex justify-between items-end">
        <div>
          <h1 className={cn(APP_TYPO.pageTitle, a.head)}>
            {t('Ειδοποιήσεις', 'Notifications')}
          </h1>
          <p className={cn(APP_TYPO.pageSub, 'mt-1', a.sub)}>
            {totalUnread === 0
              ? t('Τα είδες όλα!', "You're all caught up!")
              : unreadCount > 0 && wallUnread > 0
                ? t(
                    `${countNoun(totalUnread, 'νέα', 'νέες')} · ${countNoun(unreadCount, 'ειδοποίηση', 'ειδοποιήσεις')} και ${wallUnread} στον τοίχο`,
                    `${totalUnread} new · ${countNoun(unreadCount, 'notification', 'notifications')} and ${wallUnread} on the wall`,
                  )
                : t(countNoun(totalUnread, 'νέα', 'νέες'), `${totalUnread} new`)}
          </p>
        </div>
        {totalUnread > 0 && (
          <button
            type="button"
            onClick={handleMarkAllRead}
            className={cn('tap-area-y text-xs font-bold transition-colors', a.link)}
          >
            {t('Σήμανση όλων', 'Mark all read')}
          </button>
        )}
      </div>

      <details className="group">
        <summary className={cn('inline-flex cursor-pointer list-none items-center gap-1 min-h-8 text-xs font-semibold', a.sub)}>
          {t('Συχνότητα', 'Frequency')}:{' '}
          {digest === 'morning' ? t('Πρωινή σύνοψη', 'Morning digest') : digest === 'afternoon' ? t('Απογευματινή σύνοψη', 'Afternoon digest') : t('Όλες μία-μία', 'Every item')}
          <ChevronDown className="h-3.5 w-3.5 transition-transform group-open:rotate-180" aria-hidden />
        </summary>
        <div className="mt-2 flex flex-wrap gap-1.5" role="group" aria-label={t('Σύνοψη ειδοποιήσεων', 'Notification digest')}>
        {(
          [
            ['morning', 'Πρωινή σύνοψη', 'Morning digest'],
            ['afternoon', 'Απογευματινή σύνοψη', 'Afternoon digest'],
            ['off', 'Όλες μία-μία', 'Every item'],
          ] as const
        ).map(([key, el, en]) => (
          <button
            key={key}
            type="button"
            aria-pressed={digest === key}
            onClick={() => setDigest(key)}
            className={cn(
              'filter-chip inline-flex h-[1.75rem] items-center rounded-full border px-3 text-xs font-bold leading-none',
              digest === key ? 'border-accent bg-accent text-accent-fg' : 'border-border bg-surface-raised text-ink',
            )}
          >
            {t(el, en)}
          </button>
        ))}
      </div>
      </details>

      {socialOn && <WallActivityPanel title={t('Δραστηριότητα τοίχου', 'Wall activity')} />}

      <div
        className="flex gap-1.5 overflow-x-auto pb-1 noscrollbar"
        role="tablist"
        aria-label={t('Φίλτρο ειδοποιήσεων', 'Notification filter')}
      >
        {tabs.map((tab) => (
          <button
            key={tab.key}
            type="button"
            role="tab"
            aria-selected={activeTab === tab.key}
            onClick={() => setActiveTab(tab.key)}
            className={cn(
              'whitespace-nowrap px-3.5 py-1.5 rounded-full text-xs font-bold border-b-2 transition-colors',
              activeTab === tab.key ? a.tabActive : a.tabInactive,
            )}
          >
            {tab.label}
            {tab.key === 'unread' && unreadCount > 0 && (
              <span
                className={cn(
                  'ml-1.5 inline-flex items-center justify-center w-4 h-4 rounded-full text-xs text-white font-bold',
                  a.dot,
                )}
              >
                {unreadCount}
              </span>
            )}
          </button>
        ))}
      </div>

      <ResourceStateGate
        isLoading={isLoading}
        isError={isError}
        onRetry={() => void refetch()}
        loading={<ListViewSkeleton count={4} variant="notification-row" />}
        errorTitle={t('Αδυναμία φόρτωσης ειδοποιήσεων', 'Could not load notifications')}
      >
      {visibleNotifs.length === 0 ? (
        <EmptyState
          icon={BellOff}
          character="spark"
          title={
            activeTab === 'unread'
              ? t('Καμία μη αναγνωσμένη ειδοποίηση', 'No unread notifications')
              : activeTab === 'matches'
                ? t('Καμία ειδοποίηση ταιριάσματος', 'No match notifications')
                : activeTab === 'messages'
                  ? t('Καμία ειδοποίηση μηνύματος', 'No message notifications')
                  : activeTab === 'system'
                    ? t('Καμία ειδοποίηση συστήματος', 'No system notifications')
                    : t('Καμία ειδοποίηση', 'No notifications')
          }
          actionLabel={t('Ανακάλυψη', 'Discover')}
          onAction={() => navigate('/')}
        />
      ) : (
        <div className="space-y-4">
          {todayNotifs.length > 0 && (
            <div className="space-y-2">
              <h3 className={cn('text-xs font-bold tracking-wider ', a.muted)}>
                {tu('Νέες', 'New')} ({todayNotifs.length})
              </h3>
              {todayNotifs.map((notif) => renderNotifRow(notif, true))}
            </div>
          )}
          {earlierNotifs.length > 0 && (
            <div className="space-y-2">
              <h3 className={cn('text-xs font-bold tracking-wider ', a.muted)}>
                {tu('Προηγούμενες', 'Earlier')}
              </h3>
              {earlierNotifs.slice(0, earlierLimit).map((notif) => renderNotifRow(notif, false))}
              {earlierNotifs.length > earlierLimit && (
                <div className="flex justify-center pt-1">
                  <button
                    type="button"
                    onClick={() => setEarlierLimit((n) => n + 12)}
                    className="min-h-8 rounded-full border border-border bg-surface-raised px-4 text-xs font-bold text-ink hover:border-border-strong"
                  >
                    {t(`Περισσότερες ειδοποιήσεις (${earlierNotifs.length - earlierLimit})`, `More notifications (${earlierNotifs.length - earlierLimit})`)}
                  </button>
                </div>
              )}
            </div>
          )}
        </div>
      )}
      </ResourceStateGate>
    </div>
  );
}
