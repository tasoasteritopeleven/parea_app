import { Phone, Video } from 'lucide-react';
import { useLanguage } from '../../lib/i18n';
import { useCallPresence } from '../../hooks/useCallPresence';
import { useStore } from '../../store';

/**
 * Φ29 — «a call is on in this chat»: one slim line with a join button, shown
 * only while someone is in a call you are not in. Nothing at all otherwise.
 */
export function CallInProgressBar({
  conversationId,
  inCall,
  onJoin,
}: {
  conversationId: string | undefined;
  inCall: boolean;
  onJoin: (mode: 'video' | 'audio') => void;
}) {
  const { t } = useLanguage();
  const presence = useCallPresence(conversationId);
  const users = useStore((s) => s.users);
  if (!presence || inCall) return null;
  const mode = presence.mode ?? 'video';
  const starter = users.find((u) => u.id === presence.startedBy)?.name.split(' ')[0];
  const Icon = mode === 'video' ? Video : Phone;
  return (
    <div role="status" className="flex items-center gap-2 border-b border-emerald-500/30 bg-emerald-500/10 px-3 py-1.5 text-xs font-semibold text-ink">
      <span className="h-1.5 w-1.5 shrink-0 rounded-full bg-emerald-500 animate-pulse" aria-hidden />
      <Icon className="h-3.5 w-3.5 shrink-0" aria-hidden />
      <span className="min-w-0 flex-1 truncate">
        {starter
          ? t(`Ο/Η ${starter} ξεκίνησε κλήση · ${presence.count} μέσα`, `${starter} started a call · ${presence.count} in`)
          : t(`Κλήση σε εξέλιξη · ${presence.count} μέσα`, `Call in progress · ${presence.count} in`)}
      </span>
      <button
        type="button"
        onClick={() => onJoin(mode)}
        className="min-h-8 shrink-0 rounded-full bg-emerald-600 px-3 text-xs font-bold text-white hover:bg-emerald-700"
      >
        {t('Μπες', 'Join')}
      </button>
    </div>
  );
}
