import { useEffect, useRef, useState } from 'react';
import { ChevronLeft, ChevronRight } from 'lucide-react';
import { useLanguage } from '../../lib/i18n';
import { cn } from '../../lib/utils';
import { isLiveCatalogEvent } from '../../lib/eventDisplay';
import { useDiscoverCardImageDepth } from '../../hooks/useDiscoverCardImageDepth';
import type { EventCardImageDepth } from '../../lib/discoverCardImagePreview';
import type { BackupEventSuggestion, PlanBTrigger } from '../../lib/conditions/backupPlan';
import type { Event } from '../../types';
import { useCoverTone } from '../../hooks/useCoverTone';
import { useConditionsCoverTheme } from '../../hooks/useConditionsCoverTheme';
import type { ConditionsSectionId } from '../../types/chat';
import { useUIStore } from '../../store/uiStore';
import { ConditionsPhotoBackdrop } from './ConditionsPhotoBackdrop';
import { EventConditionsPanel } from './EventConditionsPanel';
import { EventConditionsExtendedPanel } from './EventConditionsExtendedPanel';
import { MinimalConditionsSummary } from './MinimalConditionsSummary';
import { PlanBCompareModal } from './PlanBCompareModal';

interface EventConditionsDeckProps {
  event: Event;
  compact?: boolean;
  /** Optional header slot rendered on the left of the compact/extended switcher. */
  headerLeft?: React.ReactNode;
  /** Optional bottom CTA rendered inside the unified photo-backed deck card. */
  footer?: React.ReactNode;
  /** Optional card-image height depth override (defaults to user's saved card-photo depth). */
  imageDepth?: EventCardImageDepth;
  /** Additional classes for the outer photo-backed deck card. */
  className?: string;
  /** Extra top padding so overlay modal chrome does not cover the title. */
  overlayChrome?: boolean;
  /** When true, omits the inner rounded card frame & backdrop because the parent Modal renders the photo. */
  bare?: boolean;
  /** Optional initial pane & section focus from a SmartRef deep link. */
  initialPane?: 0 | 1;
  focusSection?: ConditionsSectionId;
  deepLinkNonce?: number;
  /** Optional handler to open Plan B comparison inside the parent modal/sheet instead of a nested modal. */
  onCompareBackups?: (
    backups: BackupEventSuggestion[],
    trigger: PlanBTrigger,
    rainChance?: number | null,
  ) => void;
}

const SWIPE_THRESHOLD_PX = 36;
const QUICK_FLICK_PX = 18;
const QUICK_FLICK_VELOCITY = 0.22; // px/ms

interface GestureState {
  startX: number;
  startY: number;
  startTime: number;
  lastDx: number;
  axis: 'undecided' | 'horizontal' | 'vertical';
  ignored: boolean;
}

/**
 * Two-pane horizontal swipeable deck for «Πριν πας»:
 * - Pane 0: «Συνοπτική μορφή» (EventConditionsPanel)
 * - Pane 1 (swipe left): «Εκτεταμένη μορφή» (EventConditionsExtendedPanel)
 *
 * Displays the selected event's original cover photo as a layered backdrop
 * matching the active card-image height depth (`Συμπαγής` → `Πλήρης`), with
 * frosted-glass content surfaces for high contrast in light and dark modes.
 */
export function EventConditionsDeck({
  event,
  compact = false,
  headerLeft,
  footer,
  imageDepth,
  className,
  overlayChrome = false,
  bare = false,
  initialPane,
  focusSection,
  deepLinkNonce,
  onCompareBackups,
}: EventConditionsDeckProps) {
  const { t } = useLanguage();
  const { depth: storedDepth } = useDiscoverCardImageDepth();
  const depth = imageDepth ?? storedDepth;
  const isFullBackdrop = depth === 'full';
  const isCancelled = !isLiveCatalogEvent(event);
  const coverTone = useCoverTone(event);
  const { isPhotoBand } = useConditionsCoverTheme();
  const lightCover = !isPhotoBand && coverTone === 'light';
  const photoType = isPhotoBand ? isFullBackdrop : isFullBackdrop && !lightCover;
  const sheetTone = isPhotoBand
    ? isFullBackdrop
      ? 'dark'
      : undefined
    : isFullBackdrop
      ? coverTone
      : undefined;

  const minimalMode = useUIStore((s) => s.minimalMode);
  const [expandedInMinimal, setExpandedInMinimal] = useState(
    Boolean(focusSection || initialPane === 1),
  );

  const [activePane, setActivePane] = useState<0 | 1>(initialPane ?? 0);
  const [dragOffset, setDragOffset] = useState(0);
  const [isDragging, setIsDragging] = useState(false);

  useEffect(() => {
    if (deepLinkNonce && initialPane !== undefined) {
      setActivePane(initialPane);
      setDragOffset(0);
      setIsDragging(false);
    }
  }, [deepLinkNonce, initialPane]);
  const [localPlanB, setLocalPlanB] = useState<{
    backups: BackupEventSuggestion[];
    trigger: PlanBTrigger;
    rainChance?: number | null;
  } | null>(null);

  const handleCompareBackups = (
    backups: BackupEventSuggestion[],
    trigger: PlanBTrigger,
    rainChance?: number | null,
  ) => {
    if (onCompareBackups) {
      onCompareBackups(backups, trigger, rainChance);
    } else {
      setLocalPlanB({ backups, trigger, rainChance });
    }
  };

  const viewportRef = useRef<HTMLDivElement>(null);
  const activePaneRef = useRef<0 | 1>(activePane);
  activePaneRef.current = activePane;

  const gestureRef = useRef<GestureState | null>(null);
  const mouseActiveRef = useRef(false);

  const goTo = (next: 0 | 1) => {
    setActivePane(next);
    setDragOffset(0);
    setIsDragging(false);
  };

  useEffect(() => {
    const viewport = viewportRef.current;
    if (!viewport) return;

    const begin = (clientX: number, clientY: number, target: EventTarget | null) => {
      const el = target instanceof HTMLElement ? target : null;
      const insideInnerScroller = Boolean(el?.closest('[data-horizontal-scroll]'));
      gestureRef.current = {
        startX: clientX,
        startY: clientY,
        startTime: Date.now(),
        lastDx: 0,
        axis: 'undecided',
        ignored: insideInnerScroller,
      };
    };

    const move = (clientX: number, clientY: number, preventDefault?: () => void) => {
      const g = gestureRef.current;
      if (!g || g.ignored) return;

      const dx = clientX - g.startX;
      const dy = clientY - g.startY;

      if (g.axis === 'undecided') {
        if (Math.abs(dx) < 8 && Math.abs(dy) < 8) return;
        if (Math.abs(dx) >= Math.abs(dy) * 1.1) {
          g.axis = 'horizontal';
          setIsDragging(true);
        } else {
          // Vertical pans belong to the modal scroller. Ignore the rest of
          // this gesture so we never call preventDefault on a phone swipe.
          g.axis = 'vertical';
          g.ignored = true;
          return;
        }
      }

      if (g.axis !== 'horizontal') return;

      // Mouse only — touchmove stays passive so iOS can scroll the modal.
      preventDefault?.();

      const currentPane = activePaneRef.current;
      const pullingPastEdge = (currentPane === 0 && dx > 0) || (currentPane === 1 && dx < 0);
      const width = viewport.clientWidth || 320;
      const damped = pullingPastEdge ? dx * 0.22 : Math.max(-width, Math.min(width, dx));
      g.lastDx = damped;
      setDragOffset(damped);
    };

    const finish = () => {
      const g = gestureRef.current;
      gestureRef.current = null;
      mouseActiveRef.current = false;

      if (!g || g.axis !== 'horizontal') {
        setIsDragging(false);
        setDragOffset(0);
        return;
      }

      const dx = g.lastDx;
      const elapsed = Math.max(1, Date.now() - g.startTime);
      const velocity = Math.abs(dx) / elapsed;
      const passed =
        Math.abs(dx) >= SWIPE_THRESHOLD_PX ||
        (Math.abs(dx) >= QUICK_FLICK_PX && velocity >= QUICK_FLICK_VELOCITY);

      const currentPane = activePaneRef.current;
      if (passed && dx < 0 && currentPane === 0) {
        setActivePane(1);
      } else if (passed && dx > 0 && currentPane === 1) {
        setActivePane(0);
      }

      setDragOffset(0);
      setIsDragging(false);
    };

    const onTouchStart = (e: TouchEvent) => {
      if (e.touches.length !== 1) return;
      const touch = e.touches[0];
      begin(touch.clientX, touch.clientY, e.target);
    };

    const onTouchMove = (e: TouchEvent) => {
      if (e.touches.length !== 1) return;
      const touch = e.touches[0];
      // Passive: a non-passive listener on this overflow-hidden viewport
      // blocks ancestor scrolling on iOS even when we skip preventDefault.
      move(touch.clientX, touch.clientY);
    };

    const onTouchEnd = () => finish();

    const onMouseDown = (e: MouseEvent) => {
      if (e.button !== 0) return;
      const el = e.target instanceof HTMLElement ? e.target : null;
      if (el?.closest('button, a, input, textarea, select, [data-horizontal-scroll]')) return;
      mouseActiveRef.current = true;
      begin(e.clientX, e.clientY, e.target);
    };

    const onMouseMove = (e: MouseEvent) => {
      if (!mouseActiveRef.current) return;
      move(e.clientX, e.clientY, () => e.preventDefault());
    };

    const onMouseUp = () => {
      if (!mouseActiveRef.current) return;
      finish();
    };

    viewport.addEventListener('touchstart', onTouchStart, { passive: true });
    viewport.addEventListener('touchmove', onTouchMove, { passive: true });
    viewport.addEventListener('touchend', onTouchEnd, { passive: true });
    viewport.addEventListener('touchcancel', onTouchEnd, { passive: true });
    viewport.addEventListener('mousedown', onMouseDown);
    window.addEventListener('mousemove', onMouseMove);
    window.addEventListener('mouseup', onMouseUp);

    return () => {
      viewport.removeEventListener('touchstart', onTouchStart);
      viewport.removeEventListener('touchmove', onTouchMove);
      viewport.removeEventListener('touchend', onTouchEnd);
      viewport.removeEventListener('touchcancel', onTouchEnd);
      viewport.removeEventListener('mousedown', onMouseDown);
      window.removeEventListener('mousemove', onMouseMove);
      window.removeEventListener('mouseup', onMouseUp);
    };
  }, []);

  const onKeyDownTabs: React.KeyboardEventHandler<HTMLButtonElement> = (e) => {
    if (e.key === 'ArrowRight') {
      e.preventDefault();
      goTo(1);
    } else if (e.key === 'ArrowLeft') {
      e.preventDefault();
      goTo(0);
    }
  };

  if (minimalMode && !expandedInMinimal) {
    return (
      <>
        <MinimalConditionsSummary
          event={event}
          headerLeft={headerLeft}
          footer={footer}
          bare={bare}
          className={className}
          onExpandFull={() => setExpandedInMinimal(true)}
          onCompareBackups={handleCompareBackups}
        />
        {localPlanB && (
          <PlanBCompareModal
            open
            onClose={() => setLocalPlanB(null)}
            anchorEvent={event}
            backups={localPlanB.backups}
            trigger={localPlanB.trigger}
            rainChance={localPlanB.rainChance}
          />
        )}
      </>
    );
  }

  return (
    <div
      className={cn(
        bare
          ? 'relative'
          : 'relative overflow-hidden rounded-2xl border border-border/80 bg-surface-raised shadow-soft',
        className,
      )}
      data-conditions-deck=""
      data-image-depth={depth}
      data-cover-tone={isPhotoBand ? 'dark' : coverTone}
      data-cover-presentation={isPhotoBand ? 'photo-band' : 'sampled'}
    >
      {/* Real event cover photo fills the widget with no padded gap */}
      {!bare && (
        <ConditionsPhotoBackdrop
          event={event}
          depth={depth}
          grayscale={isCancelled}
          tone={coverTone}
          presentation={isPhotoBand ? 'photo-band' : 'sampled'}
        />
      )}

      <div
        className={cn(
          bare ? 'space-y-3' : 'relative z-10 space-y-3',
          !bare && (overlayChrome ? 'px-3.5 pb-3.5 pt-14 sm:px-4 sm:pb-4 sm:pt-16' : 'p-3.5 sm:p-4'),
        )}
      >
        {/* Header row floating cleanly over the top photo band */}
        <div className="flex flex-wrap items-center justify-between gap-2 pb-1">
          {headerLeft ? (
            <div
              className={cn(
                'min-w-0 flex-1',
                lightCover
                  ? 'text-ink'
                  : 'text-white drop-shadow-[0_1px_2px_rgba(0,0,0,0.7)]',
              )}
            >
              {headerLeft}
            </div>
          ) : null}

          <div className="flex items-center gap-1.5 shrink-0">
            {minimalMode && (
              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  setExpandedInMinimal(false);
                }}
                className="tap-area min-h-7 rounded-xl border border-white/25 bg-surface-raised/85 px-2.5 text-2xs font-semibold text-ink shadow-soft backdrop-blur-md hover:bg-surface-raised"
              >
                {t('Σύμπτυξη', 'Simple')}
              </button>
            )}
          <div
            role="tablist"
            aria-label={t('Επιλογή προβολής συνθηκών', 'Conditions view selection')}
            className="inline-flex shrink-0 items-center gap-0.5 rounded-xl border border-white/25 bg-surface-raised/85 p-0.5 shadow-soft backdrop-blur-md"
          >
            <button
              type="button"
              role="tab"
              aria-selected={activePane === 0}
              onClick={(e) => {
                e.stopPropagation();
                goTo(0);
              }}
              onKeyDown={onKeyDownTabs}
              className={cn(
                'tap-area min-h-7 whitespace-nowrap rounded-lg px-2.5 text-2xs font-semibold transition-colors',
                activePane === 0 ? 'bg-surface-raised text-ink shadow-soft' : 'text-ink-muted hover:text-ink',
              )}
            >
              {t('Συνοπτική', 'Summary')}
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={activePane === 1}
              onClick={(e) => {
                e.stopPropagation();
                goTo(1);
              }}
              onKeyDown={onKeyDownTabs}
              className={cn(
                'tap-area min-h-7 whitespace-nowrap rounded-lg px-2.5 text-2xs font-semibold transition-colors',
                activePane === 1 ? 'bg-surface-raised text-ink shadow-soft' : 'text-ink-muted hover:text-ink',
              )}
            >
              {t('Εκτεταμένη', 'Extended')}
            </button>
          </div>
          </div>
        </div>

        {/* Horizontal swipe viewport */}
        <div
          ref={viewportRef}
          data-conditions-swipe-viewport=""
          className={cn('overflow-hidden', isDragging && 'select-none')}
        >
          <div
            className={cn(
              'flex items-start will-change-transform',
              !isDragging && 'transition-transform duration-200 ease-out motion-reduce:transition-none',
            )}
            style={{
              transform: `translate3d(calc(${activePane * -100}% + ${dragOffset}px), 0, 0)`,
            }}
          >
            {/* Slide 0: Συνοπτική μορφή */}
            <div
              role="tabpanel"
              aria-hidden={activePane !== 0 && !isDragging}
              inert={activePane !== 0 && !isDragging ? true : undefined}
              className={cn(
                'w-full shrink-0 px-0.5',
                activePane !== 0 && !isDragging && 'h-0 overflow-hidden pointer-events-none',
              )}
            >
              <EventConditionsPanel
                event={event}
                compact={compact}
                onPhotoFooter={photoType}
                coverTone={sheetTone}
                onOpenExtended={() => goTo(1)}
                onCompareBackups={handleCompareBackups}
              />
            </div>

            {/* Slide 1: Εκτεταμένη μορφή */}
            <div
              role="tabpanel"
              aria-hidden={activePane !== 1 && !isDragging}
              inert={activePane !== 1 && !isDragging ? true : undefined}
              className={cn(
                'w-full shrink-0 px-0.5',
                activePane !== 1 && !isDragging && 'h-0 overflow-hidden pointer-events-none',
              )}
            >
              <EventConditionsExtendedPanel
                event={event}
                compact={compact}
                onPhotoFooter={photoType}
                coverTone={sheetTone}
                focusSection={focusSection}
                deepLinkNonce={deepLinkNonce}
                onCompareBackups={handleCompareBackups}
              />
            </div>
          </div>
        </div>

        {/* Minimalist swipe pagination indicator & dual-chevron icon toggle */}
        <div
          className={cn(
            'flex items-center justify-between gap-2 border-t pt-2',
            isFullBackdrop ? 'border-white/25' : 'border-border',
          )}
        >
          <div className="flex items-center gap-1.5" aria-hidden>
            <span
              className={cn(
                'h-1.5 rounded-full transition-all duration-200',
                activePane === 0
                  ? isFullBackdrop
                    ? 'w-5 bg-white shadow-soft'
                    : 'w-5 bg-accent'
                  : isFullBackdrop
                    ? 'w-1.5 bg-white/45'
                    : 'w-1.5 bg-border',
              )}
            />
            <span
              className={cn(
                'h-1.5 rounded-full transition-all duration-200',
                activePane === 1
                  ? isFullBackdrop
                    ? 'w-5 bg-white shadow-soft'
                    : 'w-5 bg-accent'
                  : isFullBackdrop
                    ? 'w-1.5 bg-white/45'
                    : 'w-1.5 bg-border',
              )}
            />
          </div>

          <button
            type="button"
            onClick={(e) => {
              e.preventDefault();
              e.stopPropagation();
              goTo(activePane === 0 ? 1 : 0);
            }}
            aria-label={
              activePane === 0
                ? t('Εναλλαγή σε εκτεταμένη προβολή', 'Switch to extended view')
                : t('Εναλλαγή σε συνοπτική προβολή', 'Switch to summary view')
            }
            title={
              activePane === 0
                ? t('Εκτεταμένη προβολή', 'Extended view')
                : t('Συνοπτική προβολή', 'Summary view')
            }
            className={cn(
              'tap-area inline-flex h-8 w-9 items-center justify-center rounded-full border transition-colors',
              isFullBackdrop
                ? 'border-white/25 bg-surface-raised/85 text-ink shadow-soft backdrop-blur-md hover:bg-surface-raised'
                : 'border-border bg-surface text-ink hover:bg-surface-raised',
            )}
          >
            <ChevronLeft
              className={cn(
                'h-3.5 w-3.5 -mr-0.5 transition-opacity',
                activePane === 1 ? 'text-accent opacity-100' : 'text-ink-muted opacity-45',
              )}
              aria-hidden
            />
            <ChevronRight
              className={cn(
                'h-3.5 w-3.5 -ml-0.5 transition-opacity',
                activePane === 0 ? 'text-accent opacity-100' : 'text-ink-muted opacity-45',
              )}
              aria-hidden
            />
          </button>
        </div>

        {footer ? <div>{footer}</div> : null}
      </div>

      {localPlanB && (
        <PlanBCompareModal
          open
          onClose={() => setLocalPlanB(null)}
          anchorEvent={event}
          backups={localPlanB.backups}
          trigger={localPlanB.trigger}
          rainChance={localPlanB.rainChance}
        />
      )}
    </div>
  );
}
