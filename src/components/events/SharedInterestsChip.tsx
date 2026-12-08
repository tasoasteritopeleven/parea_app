import { useId, useState } from 'react';
import { Heart } from 'lucide-react';
import { useLanguage } from '../../lib/i18n';
import { interestLabel } from '../../lib/interests';
import { sharedInterestsWith } from '../../lib/matching';
import { countNoun } from '../../lib/plural';
import { useCategoryLabel } from '../../hooks/useCategoryLabel';
import type { Event, User } from '../../types';

/**
 * «2 κοινά ενδιαφέροντα» instead of an unexplained match percentage. One tap names
 * them. Nothing in common, no chip.
 */
export function SharedInterestsChip({ user, event }: { user: User; event: Event }) {
  const { t, language } = useLanguage();
  const categoryLabel = useCategoryLabel();
  const [open, setOpen] = useState(false);
  const id = useId();
  const shared = sharedInterestsWith(user, event);
  if (shared.length === 0) return null;
  const names = shared.map((value) => (value === event.category ? categoryLabel(value) : interestLabel(value, language)));
  return (
    <>
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        aria-expanded={open}
        aria-controls={id}
        className="tap-area inline-flex min-h-7 items-center gap-1 rounded-full border border-accent/20 bg-accent-soft px-2.5 text-xs font-bold text-accent-strong focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent"
      >
        <Heart className="h-3 w-3 fill-current" aria-hidden />
        {t(
          countNoun(shared.length, 'κοινό ενδιαφέρον', 'κοινά ενδιαφέροντα'),
          countNoun(shared.length, 'shared interest', 'shared interests'),
        )}
      </button>
      {open && (
        <p id={id} className="basis-full text-xs font-medium text-ink-muted">
          {t('Κοινά με σένα:', 'In common with you:')} {names.join(', ')}
        </p>
      )}
    </>
  );
}
