import { ReactNode, useId, useRef } from 'react';
import { createPortal } from 'react-dom';
import { X } from 'lucide-react';
import { cn } from '../../lib/utils';
import { useLanguage } from '../../lib/i18n';
import { useOverlayBehavior } from '../../hooks/useOverlayBehavior';
import type { CoverTone } from '../../lib/coverTone';

interface ModalProps {
  open: boolean;
  onClose: () => void;
  title?: string;
  children: ReactNode;
  /** Panel class overrides (padding, spacing, width fine-tuning). */
  className?: string;
  showClose?: boolean;
  size?: 'sm' | 'md' | 'lg';
  closeOnScrim?: boolean;
  labelledBy?: string;
  aboveChat?: boolean;
  /** Photo-backed sheets: no inset padding; chrome overlays the cover. */
  flush?: boolean;
  coverTone?: CoverTone;
}

const SIZE_CLASSES: Record<NonNullable<ModalProps['size']>, string> = {
  sm: 'max-w-sm',
  md: 'max-w-md',
  lg: 'max-w-lg',
};

/**
 * Unified modal primitive (P2-T4): portal στο body, scroll lock, Escape,
 * focus trap + focus restore, scrim click, z-modal token — όλα από το
 * useOverlayBehavior core. Token-driven panel (bg-surface-raised/text-ink),
 * theme-adaptive χωρίς per-theme branches.
 */
export function Modal({
  open,
  onClose,
  title,
  children,
  className,
  showClose = true,
  size = 'md',
  closeOnScrim = true,
  labelledBy,
  aboveChat = false,
  flush = false,
  coverTone,
}: ModalProps) {
  const { t } = useLanguage();
  const panelRef = useRef<HTMLDivElement>(null);
  const titleId = useId();
  useOverlayBehavior(open, onClose, panelRef);

  if (!open) return null;

  return createPortal(
    // Stop React portal synthetic event bubbling so modals mounted inside clickable cards never trigger card navigation.
    // eslint-disable-next-line jsx-a11y/no-noninteractive-element-interactions
    <div
      className={cn('fixed inset-0 flex items-center justify-center p-4', aboveChat ? 'z-fullscreen' : 'z-modal')}
      role="dialog"
      aria-modal="true"
      aria-labelledby={labelledBy ?? (title ? titleId : undefined)}
      onClick={(e) => e.stopPropagation()}
      onMouseDown={(e) => e.stopPropagation()}
      onPointerDown={(e) => e.stopPropagation()}
      onTouchStart={(e) => e.stopPropagation()}
      onTouchEnd={(e) => e.stopPropagation()}
    >
      <button
        type="button"
        tabIndex={-1}
        aria-label={t('Κλείσιμο', 'Close')}
        onClick={closeOnScrim ? onClose : undefined}
        className="absolute inset-0 bg-black/50 backdrop-blur-sm animate-in fade-in duration-150 motion-reduce:animate-none"
      />
      <div
        ref={panelRef}
        tabIndex={-1}
        data-modal-panel=""
        data-cover-tone={coverTone}
        className={cn(
          'relative w-full min-h-0 max-h-[90vh] overflow-y-auto overscroll-contain rounded-2xl border border-border bg-surface-raised text-ink shadow-soft-lg outline-none',
          flush ? 'p-0' : 'p-4',
          'animate-in zoom-in-95 fade-in duration-200 motion-reduce:animate-none',
          SIZE_CLASSES[size],
          className,
        )}
      >
        {(title || showClose) && (
          <div
            className={cn(
              'flex items-start justify-between gap-3',
              flush ? 'absolute inset-x-0 top-0 z-20 p-4' : 'mb-4',
            )}
          >
            {title && (
              <h2 id={titleId} className="text-sm md:text-base font-bold text-ink">
                {title}
              </h2>
            )}
            {showClose && (
              <button
                type="button"
                onClick={onClose}
                className="ml-auto rounded-full p-1.5 min-h-8 min-w-8 flex items-center justify-center shrink-0 text-ink-muted hover:bg-surface hover:text-ink transition-colors"
                aria-label={t('Κλείσιμο', 'Close')}
              >
                <X className="h-4 w-4" />
              </button>
            )}
          </div>
        )}
        <div className={cn(flush ? 'text-xs leading-relaxed font-medium' : 'text-xs leading-relaxed font-medium text-ink-muted')}>
          {children}
        </div>
      </div>
    </div>,
    document.body,
  );
}
