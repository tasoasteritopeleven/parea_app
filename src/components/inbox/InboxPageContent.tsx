import { useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useMediaQuery } from '../../hooks/useMediaQuery';
import {
  Search,
  MessageSquare,
  Bell,
  CircleDashed,
} from 'lucide-react';
import { useStore } from '../../store';
import { useLanguage } from '../../lib/i18n';
import { countNoun } from '../../lib/plural';
import { usePageContrast } from '../../hooks/usePageContrast';
import { useChatStore } from '../../store/chatStore';
import { useUIStore } from '../../store/uiStore';
import { useFittedOpenConversation } from '../../hooks/useFittedOpenConversation';
import { EmptyState } from '../common/EmptyState';
import { cn } from '../../lib/utils';
import { INBOX_TYPO } from '../../lib/typographyTokens';
import type { Conversation, ConversationType } from '../../types/chat';
import { isEventPast } from '../../lib/eventDisplay';
import { PhotoOrInitials } from '../common/PhotoOrInitials';
import { CONVERSATION_TYPE_ICON } from '../chat/conversationTypeIcon';
import { useInboxConversations } from '../../hooks/useInboxConversations';
import { canOpenConversation } from '../../lib/chatPermissions';

type InboxTab = 'messages' | 'notifications';

type InboxRow = {
  key: string;
  title: string;
  imageUrl?: string;
  previewEl: string;
  previewEn: string;
  unread: number;
  members: number;
  isPast: boolean;
  groupId?: string;
  conversationId: string;
  canOpen: boolean;
  lockReason?: { el: string; en: string };
  type?: ConversationType;
};

export default function InboxPageContent() {
  const { t } = useLanguage();
  const navigate = useNavigate();
  const p = usePageContrast();
  const groups = useStore((s) => s.groups);
  const events = useStore((s) => s.events);
  const currentUser = useStore((s) => s.currentUser);
  const companyJoinRequests = useStore((s) => s.companyJoinRequests);
  const blockedUserIds = useStore((s) => s.blockedUserIds);
  const rawNotifications = useStore((s) => s.notifications);
  const notifications = rawNotifications.filter((n) => !n.forUserId || n.forUserId === currentUser?.id);
  const conversations = useChatStore((s) => s.conversations);
  const inboxConversations = useInboxConversations();
  const openConversation = useFittedOpenConversation();
  const setInboxOpen = useChatStore((s) => s.setInboxOpen);
  const ensureEventGroupConversation = useChatStore((s) => s.ensureEventGroupConversation);
  const minimalMode = useUIStore((s) => s.minimalMode);
  const isDesktop = useMediaQuery('(min-width: 768px)');

  const [activeTab, setActiveTab] = useState<InboxTab>('messages');
  const [search, setSearch] = useState('');
  const [chatFilter, setChatFilter] = useState<'active' | 'past'>('active');
  const [chatLimit, setChatLimit] = useState(12);

  /** Page density of the same chatStore truth the popup inbox uses. */
  const inboxRows = useMemo((): InboxRow[] => {
    if (!currentUser) return [];
    const now = new Date();

    return inboxConversations
      .map((c: Conversation) => {
        const group = c.groupId ? groups.find((g) => g.id === c.groupId) : undefined;
        const event = c.eventId
          ? events.find((e) => e.id === c.eventId)
          : group
            ? events.find((e) => e.id === group.eventId)
            : undefined;
        // Date and time: tonight's chat is not «past» from midnight on.
        const isPast = c.status === 'expired' || (event?.date ? isEventPast(event, now) : false);
        const perm = canOpenConversation(currentUser, c, { groups, companyJoinRequests, blockedUserIds });

        return {
          key: c.id,
          title: c.title || event?.title || t('Συνομιλία', 'Conversation'),
          imageUrl: event?.imageUrl,
          previewEl: perm.canRead ? c.lastMessagePreview.el : '',
          previewEn: perm.canRead ? c.lastMessagePreview.en : '',
          unread: perm.canRead ? c.unreadCount : 0,
          members: group?.members.length ?? c.participantUserIds.length,
          isPast,
          groupId: c.groupId,
          conversationId: c.id,
          canOpen: perm.canRead,
          lockReason: perm.reasonIfLocked,
          type: c.type,
        };
      });

  }, [inboxConversations, groups, events, currentUser, companyJoinRequests, blockedUserIds, t]);

  const filteredChats = useMemo(() => {
    return inboxRows.filter((c) => {
      if (c.isPast !== (chatFilter === 'past')) return false;
      if (!search.trim()) return true;
      return c.title.toLowerCase().includes(search.toLowerCase());
    });
  }, [inboxRows, chatFilter, search]);

  const openRow = (row: InboxRow) => {
    if (!row.canOpen) return;
    const conversation = conversations.find((c) => c.id === row.conversationId);
    const isLegacyGroup = Boolean(row.groupId) && !conversation;
    const isEventGroupThread = conversation?.type === 'event_group' || isLegacyGroup;

    // Phone: the group workspace is the full /chat/:id page. Web: same popup
    // as DMs/support — the hat inbox already opened every thread that way.
    if (row.groupId && isEventGroupThread && !isDesktop) {
      navigate(`/chat/${row.groupId}`);
      return;
    }

    if (isLegacyGroup) {
      const group = groups.find((g) => g.id === row.groupId);
      const event = events.find((e) => e.id === group?.eventId);
      if (group && event) {
        ensureEventGroupConversation({
          groupId: group.id,
          eventId: event.id,
          title: event.title,
          participantUserIds: group.members,
          meetingPoint: group.meetingPoint,
          openWindow: true,
          selfUserId: currentUser?.id,
        });
        setInboxOpen(false);
        return;
      }
    }

    setInboxOpen(false);
    openConversation(row.conversationId);
  };

  const unreadNotifications = notifications.filter((n) => !n.read).length;
  const unreadPreview = useMemo(
    () => notifications.filter((n) => !n.read).slice(0, 5),
    [notifications],
  );

  return (
    <div
      className={cn(
        minimalMode ? 'mx-auto w-full max-w-2xl pb-24 md:pb-10' : 'w-full max-w-full',
        'min-w-0 flex flex-col relative animate-in fade-in duration-500',
      )}
    >
      <div className={cn('shrink-0', minimalMode ? 'mb-6' : 'mb-4')}>
        <h1 className={cn(INBOX_TYPO.pageTitle, p.head)}>
          {t('Συνομιλίες', 'Chats')}
        </h1>
        {!minimalMode && (
          <p className={cn(INBOX_TYPO.pageSub, 'mt-1', p.sub)}>
            {t('Συνομιλίες ομάδων & ειδοποιήσεις', 'Group conversations & notifications')}
          </p>
        )}

        <div
          role="tablist"
          aria-label={t('Μηνύματα και ειδοποιήσεις', 'Messages and notifications')}
          className={cn(
            'mt-4 flex h-9 rounded-xl border p-0.5 shadow-soft',
            minimalMode
              ? 'bg-surface-raised border-[var(--minimal-rim)]'
              : p.isDark
                ? 'bg-[hsl(220_16%_16%)] border-[hsl(220_13%_22%)]'
                : 'bg-gray-50 border-gray-100',
          )}
        >
          <button
            type="button"
            role="tab"
            aria-selected={activeTab === 'messages'}
            onClick={() => setActiveTab('messages')}
            className={cn(
              'flex-1 rounded-lg transition-all flex items-center justify-center gap-1.5 min-h-8',
              INBOX_TYPO.tab,
              activeTab === 'messages'
                ? minimalMode
                  ? 'bg-accent/15 text-ink font-semibold'
                  : p.isDark
                    ? 'bg-[hsl(220_16%_22%)] text-white shadow-soft'
                    : 'bg-white text-gray-900 shadow-soft'
                : minimalMode
                  ? 'text-ink-muted hover:text-ink'
                  : p.muted,
            )}
          >
            <MessageSquare className="w-3.5 h-3.5" aria-hidden /> {t('Συνομιλίες', 'Chats')}
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={activeTab === 'notifications'}
            onClick={() => setActiveTab('notifications')}
            className={cn(
              'flex-1 rounded-lg transition-all flex items-center justify-center gap-1.5 min-h-8',
              INBOX_TYPO.tab,
              activeTab === 'notifications'
                ? minimalMode
                  ? 'bg-accent/15 text-ink font-semibold'
                  : p.isDark
                    ? 'bg-[hsl(220_16%_22%)] text-white shadow-soft'
                    : 'bg-white text-gray-900 shadow-soft'
                : minimalMode
                  ? 'text-ink-muted hover:text-ink'
                  : p.muted,
            )}
          >
            <Bell className="w-3.5 h-3.5" aria-hidden /> {t('Ειδοποιήσεις', 'Notifications')}
            {unreadNotifications > 0 && (
              <span
                className={cn(
                  'px-1.5 py-0.5 rounded-full min-w-[16px] tabular-nums',
                  minimalMode ? 'minimal-attention-badge' : 'bg-cyan-600 text-white',
                  INBOX_TYPO.badge,
                )}
              >
                {unreadNotifications}
              </span>
            )}
          </button>
        </div>
      </div>

      {activeTab === 'messages' && (
        <>
          <div className={cn('relative', minimalMode ? 'mb-5' : 'mb-4')}>
            <Search className={cn('absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4', p.muted)} />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder={t('Αναζήτηση συνομιών...', 'Search conversations...')}
              className={cn(
                'search-control w-full pl-9 pr-3 border focus:outline-none focus:ring-2 transition-all',
                minimalMode
                  ? 'h-10 rounded-2xl border-border bg-surface-raised text-ink focus:border-accent focus:ring-accent/20'
                  : 'h-9 rounded-xl shadow-soft focus:ring-cyan-500',
                INBOX_TYPO.search,
                !minimalMode && p.inputBg,
                !minimalMode && p.borderB,
              )}
            />
          </div>

          <div className={cn('flex gap-2', minimalMode ? 'mb-5' : 'mb-4')}>
            {(['active', 'past'] as const).map((key) => (
              <button
                key={key}
                type="button"
                onClick={() => setChatFilter(key)}
                className={cn(
                  'px-4 py-1.5 rounded-full transition-colors',
                  INBOX_TYPO.filter,
                  minimalMode
                    ? chatFilter === key
                      ? 'bg-ink text-surface font-bold'
                      : 'bg-ink/[0.045] text-ink-muted hover:text-ink hover:bg-ink/[0.08]'
                    : cn(
                        'shadow-soft',
                        chatFilter === key
                          ? 'bg-cyan-600 text-white'
                          : p.isDark
                            ? 'bg-gray-800 text-gray-300 border border-gray-700'
                            : 'bg-white text-gray-600 border border-gray-100',
                      ),
                )}
              >
                {key === 'active' ? t('Ενεργές', 'Active') : t('Παλαιότερες', 'Past')}
              </button>
            ))}
          </div>

          <div
            className={cn(
              'overflow-hidden',
              minimalMode
                ? 'minimal-group-card'
                : cn('rounded-2xl border shadow-soft', p.cardSurface, p.borderB),
            )}
          >
            {filteredChats.length === 0 ? (
              <EmptyState
                character="crew"
                icon={MessageSquare}
                title={
                  search
                    ? t('Καμία συνομιλία για την αναζήτηση', 'No conversations match your search')
                    : chatFilter === 'past'
                      ? t('Δεν υπάρχουν παλαιότερες συνομιλίες', 'No past conversations')
                      : t('Δεν υπάρχουν συνομιλίες', 'No conversations')
                }
                description={!search && chatFilter !== 'past' ? t('Οι συνομιλίες ομάδας εμφανίζονται εδώ μετά από αποδοχή.', 'Group chats appear here after you accept a join.') : undefined}
                actionLabel={
                  search
                    ? t('Καθαρισμός αναζήτησης', 'Clear search')
                    : chatFilter === 'past'
                      ? t('Εμφάνιση ενεργών', 'Show active')
                      : t('Βρες Nakamas', 'Find Nakamas')
                }
                onAction={
                  search
                    ? () => setSearch('')
                    : chatFilter === 'past'
                      ? () => setChatFilter('active')
                      : () => navigate('/buddy-seek')
                }
                secondaryLabel={
                  !search && chatFilter !== 'past' ? t('Εξερεύνηση', 'Explore') : undefined
                }
                onSecondary={
                  !search && chatFilter !== 'past' ? () => navigate('/') : undefined
                }
              />
            ) : (
              <div
                className={cn(
                  minimalMode
                    ? 'minimal-inset-list'
                    : cn('divide-y', p.isDark ? 'divide-white/5' : 'divide-gray-100'),
                )}
              >
                {filteredChats.slice(0, chatLimit).map((chat) => {
                  const rowClass = cn(
                    'w-full flex items-center gap-3 p-4 text-left',
                    chat.canOpen && 'transition-colors',
                    chat.canOpen && (p.isDark ? 'hover:bg-white/5' : 'hover:bg-gray-50'),
                  );
                  const inner = (
                    <>
                      <div className="relative shrink-0">
                        <div
                          className={cn(
                            'w-12 h-12 overflow-hidden rounded-full flex items-center justify-center font-bold text-base text-white',
                            chat.imageUrl && 'border-2 border-white/20',
                            p.isDark
                              ? 'bg-gradient-to-br from-cyan-600 to-blue-700'
                              : 'bg-gradient-to-br from-cyan-400 to-blue-500',
                          )}
                        >
                          {/* Without a photo, requests, organizers and support show the same icon as the hat inbox, not two letters. */}
                          <PhotoOrInitials
                            src={chat.imageUrl}
                            name={chat.title}
                            fallback={
                              chat.type && chat.type !== 'direct'
                                ? (() => {
                                    const TypeIcon = CONVERSATION_TYPE_ICON[chat.type];
                                    return <TypeIcon className="h-5 w-5" aria-hidden />;
                                  })()
                                : undefined
                            }
                          />
                        </div>
                      </div>
                      <div className="flex-1 min-w-0">
                        <div className="flex items-center justify-between gap-2">
                          <h3
                            className={cn(
                              INBOX_TYPO.rowTitle,
                              chat.unread > 0 ? 'font-bold' : 'font-medium',
                              p.head,
                            )}
                          >
                            {chat.title}
                          </h3>
                          <span className={cn(INBOX_TYPO.rowMeta, 'shrink-0', p.muted)}>
                            {chat.members} {t('μέλη', 'members')}
                          </span>
                        </div>
                        {chat.canOpen && (chat.previewEl || chat.previewEn) && (
                          <p className={cn(INBOX_TYPO.rowPreview, 'mt-0.5', p.sub)}>
                            {t(chat.previewEl, chat.previewEn)}
                          </p>
                        )}
                        {chat.lockReason && (
                          <p className={cn(INBOX_TYPO.rowPreview, 'mt-0.5', p.muted)}>
                            {t(chat.lockReason.el, chat.lockReason.en)}
                          </p>
                        )}
                      </div>
                      {chat.unread > 0 && (
                        <span
                          className={cn(
                            'min-w-[20px] h-5 px-1.5 flex items-center justify-center rounded-full shrink-0 shadow-soft tabular-nums',
                            minimalMode ? 'minimal-attention-badge' : 'bg-brand text-brand-fg',
                            INBOX_TYPO.unread,
                          )}
                        >
                          {chat.unread}
                        </span>
                      )}
                    </>
                  );
                  return chat.canOpen ? (
                    <button
                      key={chat.key}
                      type="button"
                      onClick={() => openRow(chat)}
                      className={rowClass}
                    >
                      {inner}
                    </button>
                  ) : (
                    <div key={chat.key} className={rowClass}>
                      {inner}
                    </div>
                  );
                })}
                {filteredChats.length > chatLimit && (
                  <div className="flex justify-center p-3">
                    <button
                      type="button"
                      onClick={() => setChatLimit((n) => n + 12)}
                      className="min-h-8 rounded-full border border-border bg-surface-raised px-4 text-xs font-bold text-ink hover:border-border-strong"
                    >
                      {t(`Περισσότερες συνομιλίες (${filteredChats.length - chatLimit})`, `More conversations (${filteredChats.length - chatLimit})`)}
                    </button>
                  </div>
                )}
              </div>
            )}
          </div>
        </>
      )}

      {activeTab === 'notifications' && (
        <div
          className={cn(
            'overflow-hidden',
            minimalMode
              ? 'minimal-group-card'
              : cn('rounded-2xl border shadow-soft', p.cardSurface, p.borderB),
          )}
        >
          {unreadPreview.length === 0 ? (
            <div className="p-5 text-center flex flex-col items-center">
              <CircleDashed className={cn('w-10 h-10 mb-3 opacity-40', p.muted)} />
              <h3 className={cn('font-bold text-sm mb-2', p.head)}>
                {t('Τα είδες όλα', "You're all caught up")}
              </h3>
              <button
                type="button"
                onClick={() => navigate('/notifications')}
                className={cn('mt-2 px-4 py-1.5 min-h-8 rounded-full bg-cyan-600 hover:bg-cyan-700 text-white shadow-soft', INBOX_TYPO.cta)}
              >
                {t('Όλες οι ειδοποιήσεις', 'All Notifications')}
              </button>
              <button
                type="button"
                onClick={() => navigate('/buddy-seek')}
                className={cn('mt-2 text-xs font-bold underline underline-offset-2', p.muted)}
              >
                {t('Βρες Nakamas', 'Find Nakamas')}
              </button>
            </div>
          ) : (
            <>
              <div className={cn('px-4 py-3 border-b flex items-center justify-between', p.borderB)}>
                <h3 className={cn('font-bold text-sm', p.head)}>
                  {t(countNoun(unreadNotifications, 'νέα', 'νέες'), `${unreadNotifications} new`)}
                </h3>
                <button
                  type="button"
                  onClick={() => navigate('/notifications')}
                  className={cn('text-xs font-bold underline underline-offset-2', p.muted)}
                >
                  {t('Όλες', 'All')}
                </button>
              </div>
              <ul
                className={cn(
                  minimalMode
                    ? 'minimal-inset-list'
                    : cn('divide-y', p.isDark ? 'divide-white/5' : 'divide-gray-100'),
                )}
              >
                {unreadPreview.map((n) => (
                  <li key={n.id}>
                    <button
                      type="button"
                      onClick={() => navigate('/notifications')}
                      className="w-full text-left px-4 py-3 min-h-12 hover:bg-black/[0.03] dark:hover:bg-white/[0.04] transition-colors"
                    >
                      <span className={cn('block text-sm font-bold line-clamp-2', p.head)}>
                        {t(n.messageGr ?? '', n.messageEn ?? '')}
                      </span>
                      <span className={cn('block text-2xs font-medium mt-0.5', p.muted)}>
                        {t(n.timeGr ?? '', n.timeEn ?? '')}
                      </span>
                    </button>
                  </li>
                ))}
              </ul>
            </>
          )}
        </div>
      )}
    </div>
  );
}
