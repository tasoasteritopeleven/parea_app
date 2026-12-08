import { useLanguage } from '../../lib/i18n';
import { usePageContrast } from '../../hooks/usePageContrast';
import { useConditionsCoverTheme } from '../../hooks/useConditionsCoverTheme';
import { CONDITIONS_COVER_THEMES } from '../../lib/conditionsCoverThemes';
import { cn } from '../../lib/utils';

export function ConditionsCoverThemeSetting() {
  const { t } = useLanguage();
  const a = usePageContrast();
  const { theme, setTheme } = useConditionsCoverTheme();

  return (
    <div
      className="space-y-3"
      role="group"
      aria-label={t('Εξώφυλλο greeting / Πριν πας', 'Greeting / Before you go cover')}
    >
      {CONDITIONS_COVER_THEMES.map(({ id, labelKey, descKey }) => (
        <button
          key={id}
          type="button"
          data-cover-theme-option={id}
          onClick={() => setTheme(id)}
          className={cn(
            'w-full flex items-start justify-between gap-3 p-4 rounded-xl border text-left transition-colors',
            theme === id
              ? cn(a.isDark ? 'border-cyan-500/50 bg-cyan-900/20' : 'border-cyan-300 bg-cyan-50/80')
              : cn(a.borderB, a.itemHover),
          )}
        >
          <div>
            <span className={cn('text-sm font-bold block', a.head)}>
              {t(labelKey[0], labelKey[1])}
            </span>
            <span className={cn('text-xs font-medium mt-0.5 block', a.sub)}>
              {t(descKey[0], descKey[1])}
            </span>
          </div>
          {theme === id && (
            <span
              className={cn(
                'text-xs font-bold tracking-wider shrink-0 px-2 py-1 rounded-full',
                a.isDark ? 'bg-cyan-500/20 text-cyan-300' : 'bg-cyan-100 text-cyan-700',
              )}
            >
              {t('Ενεργό', 'Active')}
            </span>
          )}
        </button>
      ))}
    </div>
  );
}
