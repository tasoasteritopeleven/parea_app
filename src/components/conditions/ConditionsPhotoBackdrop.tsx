import { EventCoverImg } from '../common/EventCoverImg';
import { cn } from '../../lib/utils';
import type { CoverTone } from '../../lib/coverTone';
import type { EventCardImageDepth } from '../../lib/discoverCardImagePreview';
import type { ConditionsCoverTheme } from '../../lib/conditionsCoverThemes';
import { useConditionsCoverTheme } from '../../hooks/useConditionsCoverTheme';
import type { Event } from '../../types';

/**
 * Vertical photo coverage inside «Πριν πας» mirroring the 7 card-image height
 * levels (`Συμπαγής` → `Πλήρης`). Every intermediate level dissolves smoothly
 * into the raised card canvas so the photo frames the widget cleanly without
 * harsh seams.
 */
const CONDITIONS_BACKDROP_HEIGHT: Record<EventCardImageDepth, string> = {
  photo: 'h-[22%] min-h-[5.5rem]',
  title: 'h-[34%] min-h-[8rem]',
  facts: 'h-[48%] min-h-[11rem]',
  organizer: 'h-[62%] min-h-[14rem]',
  roomy: 'h-[76%] min-h-[17rem]',
  divider: 'h-[88%] min-h-[20rem]',
  full: 'h-full',
};

interface ConditionsPhotoBackdropProps {
  event: Event;
  depth: EventCardImageDepth;
  /** Keep grayscale tone for cancelled/archived events, matching EventCard. */
  grayscale?: boolean;
  /** Sampled cover tone so the scrim keeps type readable on light and dark photos. */
  tone?: CoverTone;
  /** Override the persisted Settings theme (tests / explicit Peek layouts). */
  presentation?: ConditionsCoverTheme;
}

/**
 * Atmospheric backdrop displaying the selected event's original cover photo
 * behind the «Πριν πας» weather/traffic widget at the active card-image depth.
 *
 * Two persisted presentations:
 * - `sampled`: full-bleed on `full` depth, light or dark scrim from the photo.
 * - `photo-band`: top-band crop with a fixed black veil and white type.
 */
export function ConditionsPhotoBackdrop({
  event,
  depth,
  grayscale = false,
  tone = 'dark',
  presentation,
}: ConditionsPhotoBackdropProps) {
  const { theme } = useConditionsCoverTheme();
  const mode = presentation ?? theme;
  const photoBand = mode === 'photo-band';
  const isFull = depth === 'full';
  const light = !photoBand && tone === 'light';

  return (
    <div
      aria-hidden
      data-conditions-backdrop={depth}
      data-cover-tone={photoBand ? 'dark' : tone}
      data-cover-presentation={mode}
      className={cn(
        'pointer-events-none absolute z-0 overflow-hidden transition-[height] duration-300 ease-out motion-reduce:transition-none',
        photoBand || !isFull
          ? cn('inset-x-0 top-0', CONDITIONS_BACKDROP_HEIGHT[depth])
          : 'inset-0',
      )}
    >
      <EventCoverImg
        event={event}
        alt=""
        className={cn(
          'h-full w-full object-cover object-center',
          grayscale && 'grayscale',
        )}
      />

      {photoBand ? (
        <>
          {/* Animus photo-band: fixed dark veil + white type, with a feather into the card on partial depths. */}
          <div
            className={cn(
              'absolute inset-0',
              isFull
                ? 'bg-gradient-to-b from-black/65 via-black/30 to-black/60'
                : 'bg-gradient-to-b from-black/65 via-black/25 to-transparent',
            )}
          />
          <div className="absolute inset-0 bg-black/25" />
          {!isFull && (
            <div className="absolute inset-x-0 bottom-0 h-20 bg-gradient-to-t from-surface-raised via-surface-raised/75 to-transparent" />
          )}
        </>
      ) : (
        <>
          <div
            className={cn(
              'absolute inset-0',
              light
                ? isFull
                  ? 'bg-gradient-to-b from-white/75 via-white/45 to-white/70'
                  : 'bg-gradient-to-b from-white/70 via-white/30 to-transparent'
                : isFull
                  ? 'bg-gradient-to-b from-black/60 via-black/30 to-black/60'
                  : 'bg-gradient-to-b from-black/55 via-black/20 to-transparent',
            )}
          />
          {!isFull && (
            <div className="absolute inset-x-0 bottom-0 h-20 bg-gradient-to-t from-surface-raised via-surface-raised/75 to-transparent" />
          )}
        </>
      )}
    </div>
  );
}
