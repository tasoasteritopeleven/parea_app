import { Bot } from 'lucide-react';
import { cn } from '../../lib/utils';
import { useLanguage } from '../../lib/i18n';
import { useCopilotStore } from '../../store/copilotStore';
import { preloadCopilot } from '../../ai/launcher';

/** TopNav entry point for Nakamas AI (visible on every breakpoint). */
export function CopilotLauncher({ className, quiet = false }: { className?: string; quiet?: boolean }) {
  const { t } = useLanguage();
  const open = useCopilotStore((s) => s.open);
  const toggle = useCopilotStore((s) => s.toggle);
  return (
    <button
      type="button"
      onClick={toggle}
      onMouseEnter={preloadCopilot}
      onFocus={preloadCopilot}
      aria-expanded={open}
      aria-keyshortcuts="Control+J Meta+J"
      aria-label={t('Nakamas AI — ο βοηθός σου', 'Nakamas AI — your assistant')}
      title={t('Nakamas AI (Ctrl/⌘ J)', 'Nakamas AI (Ctrl/⌘ J)')}
      className={cn(
        'inline-flex min-h-8 items-center gap-1.5 rounded-full border text-xs font-bold transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent focus-visible:ring-offset-2',
        open
          ? 'border-accent bg-accent text-accent-fg px-3'
          : quiet
            ? 'border-transparent bg-transparent text-ink-muted hover:text-ink hover:bg-ink/[0.05] px-2 sm:px-2.5'
            : 'border-accent/30 bg-accent-soft text-ink hover:border-accent/60 px-3',
        className,
      )}
    >
      <Bot className={cn('h-4 w-4', !open && !quiet && 'text-accent')} aria-hidden />
      <span className="hidden sm:inline">AI</span>
    </button>
  );
}
