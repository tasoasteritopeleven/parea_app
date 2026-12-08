import { Maximize2, RectangleHorizontal } from 'lucide-react';
import { useLanguage } from '../../lib/i18n';
import { useConditionsCoverTheme } from '../../hooks/useConditionsCoverTheme';
import { conditionsCoverThemeLabel } from '../../lib/conditionsCoverThemes';
import { cn } from '../../lib/utils';

/** Quiet cycle between full-bleed sampled contrast and the photo-band veil. */
export function ConditionsCoverThemeToggle({ className }: { className?: string }) {
  const { t } = useLanguage();
  const { theme, cycle } = useConditionsCoverTheme();
  const current = conditionsCoverThemeLabel(theme);
  const next = conditionsCoverThemeLabel(theme === 'sampled' ? 'photo-band' : 'sampled');

  return (
    <button
      type="button"
      data-cover-theme-toggle=""
      data-cover-theme={theme}
      aria-label={t(
        `Εξώφυλλο: ${current[0]}. Άλλαξε σε ${next[0]}`,
        `Cover: ${current[1]}. Switch to ${next[1]}`,
      )}
      title={t(current[0], current[1])}
      onClick={(e) => {
        e.preventDefault();
        e.stopPropagation();
        cycle();
      }}
      className={cn(
        'tap-area inline-flex h-11 w-11 items-center justify-center rounded-full border border-white/25 bg-white/15 text-white shadow-round backdrop-blur-sm transition-transform hover:scale-105 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white/70',
        className,
      )}
    >
      {theme === 'sampled' ? (
        <Maximize2 className="h-4 w-4" aria-hidden />
      ) : (
        <RectangleHorizontal className="h-4 w-4" aria-hidden />
      )}
    </button>
  );
}
