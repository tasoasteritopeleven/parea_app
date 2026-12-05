import { useEffect, useState } from 'react';
import { Link2, X } from 'lucide-react';
import { useLanguage } from '../../lib/i18n';
import { cn } from '../../lib/utils';

const DISMISS_KEY = 'nakamas.smartLinkDiscoveryBannerDismissed.v1';
const DISMISS_EVENT = 'nakamas:smart-link-banner-dismissed';

function readDismissed(): boolean {
  try {
    return typeof localStorage !== 'undefined' && localStorage.getItem(DISMISS_KEY) === '1';
  } catch {
    return false;
  }
}

function writeDismissed(): void {
  try {
    localStorage.setItem(DISMISS_KEY, '1');
  } catch {
    /* private mode / storage unavailable */
  }
  if (typeof window !== 'undefined') {
    window.dispatchEvent(new CustomEvent(DISMISS_EVENT));
  }
}

interface SmartLinkDiscoveryBannerProps {
  onOpenPicker?: () => void;
  className?: string;
}

/**
 * Subtle, permanently dismissible discovery strip introducing Parea Smart Links
 * inside chat conversations and Nakamas AI.
 */
export function SmartLinkDiscoveryBanner({
  onOpenPicker,
  className,
}: SmartLinkDiscoveryBannerProps) {
  const { t } = useLanguage();
  const [dismissed, setDismissed] = useState<boolean>(() => readDismissed());

  useEffect(() => {
    const onDismissed = () => setDismissed(true);
    window.addEventListener(DISMISS_EVENT, onDismissed);
    return () => window.removeEventListener(DISMISS_EVENT, onDismissed);
  }, []);

  if (dismissed) return null;

  return (
    <div
      role="region"
      aria-label={t('Νέα λειτουργία έξυπνων καρτών', 'New smart links feature')}
      data-smart-link-banner=""
      className={cn(
        'flex items-center gap-2 border-b border-border/70 bg-accent-soft/55 px-3 py-1.5 text-2xs text-ink shrink-0 dark:bg-accent-soft/25',
        className,
      )}
    >
      <button
        type="button"
        onClick={onOpenPicker}
        className={cn(
          'min-w-0 flex-1 text-left leading-relaxed',
          onOpenPicker ? 'hover:opacity-90 cursor-pointer' : 'cursor-default',
        )}
      >
        <span className="inline-flex items-center gap-1 font-bold text-ink align-baseline">
          <span>{t('Έξυπνοι σύνδεσμοι Parea', 'Parea Smart Links')}</span>
          <Link2 className="inline-block h-3.5 w-3.5 shrink-0 align-text-bottom" aria-hidden />
          <span aria-hidden>·</span>
        </span>{' '}
        <span className="text-ink-muted">
          {t(
            'Νέα λειτουργία! Μοιράσου πληροφορίες από τη σελίδα/κάρτες (καιρό, κίνηση, χάρτη, κόστος, σύγκριση) βρίσκοντάς τες με / στην αρχή ή από το σύμβολο συνδέσμου πάνω',
            'New feature! Share info from the page/cards (weather, traffic, map, cost, compare) by typing / at the start or via the link icon above',
          )}{' '}
          <span className="inline-flex items-baseline whitespace-nowrap">
            <Link2 className="inline-block h-3.5 w-3.5 shrink-0 text-ink align-text-bottom" aria-hidden />.
          </span>
        </span>
      </button>
      <button
        type="button"
        onClick={() => {
          writeDismissed();
          setDismissed(true);
        }}
        aria-label={t('Κλείσιμο ενημέρωσης', 'Dismiss notice')}
        title={t('Κλείσιμο', 'Dismiss')}
        className="inline-flex h-7 w-7 shrink-0 items-center justify-center rounded-full text-ink-muted transition-colors hover:bg-ink/10 hover:text-ink"
      >
        <X className="h-3.5 w-3.5" aria-hidden />
      </button>
    </div>
  );
}
