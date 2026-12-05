import { GitMerge, LifeBuoy, Lock, Megaphone, User, Users } from 'lucide-react';
import type { ConversationType } from '../../types/chat';

/** One icon per kind of conversation, shared by the hat inbox and the Chats page. */
export const CONVERSATION_TYPE_ICON: Record<ConversationType, typeof Users> = {
  event_group: Users,
  direct: User,
  person_to_group: Lock,
  group_to_person: User,
  group_to_group: GitMerge,
  organizer_announcement: Megaphone,
  support: LifeBuoy,
};
