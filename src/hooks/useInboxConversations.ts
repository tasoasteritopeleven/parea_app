import { useMemo } from 'react';
import { useStore } from '../store';
import { useChatStore } from '../store/chatStore';
import { useLanguage } from '../lib/i18n';
import { selectInboxConversations } from '../lib/inboxConversations';
import { canListInboxConversation } from '../lib/chatPermissions';

export function useInboxConversations() {
  const viewer = useStore((s) => s.currentUser);
  const groups = useStore((s) => s.groups);
  const events = useStore((s) => s.events);
  const companyJoinRequests = useStore((s) => s.companyJoinRequests);
  const blockedUserIds = useStore((s) => s.blockedUserIds);
  const conversations = useChatStore((s) => s.conversations);
  const { t } = useLanguage();
  const fallbackTitle = t('Nakamas Εκδήλωσης', 'Event Nakamas');
  return useMemo(() => {
    const list = selectInboxConversations({
      userId: viewer?.id,
      groups,
      events,
      conversations,
      fallbackTitle,
    });
    return list.filter((c) =>
      canListInboxConversation(viewer, c, { groups, companyJoinRequests, blockedUserIds }),
    );
  }, [viewer, groups, events, conversations, fallbackTitle, companyJoinRequests, blockedUserIds]);
}
