import { useLanguage } from '../../lib/i18n';

const REPLIES = [
  { el: 'Έρχομαι', en: "I'm on my way" },
  { el: 'Έφτασα', en: 'I arrived' },
  { el: 'Θα αργήσω ~10′', en: "I'll be ~10 min late" },
  { el: 'Στην είσοδο;', en: 'Meet at the entrance?' },
  { el: 'Καφές πριν;', en: 'Coffee before?' },
  { el: 'Τα λέμε εκεί', en: 'See you there' },
  { el: 'Χρειάζομαι βοήθεια', en: 'Need help' },
];

export function QuickReplies({
  onSelect,
  disabled,
  maxItems,
}: {
  onSelect: (text: string) => void;
  disabled?: boolean;
  maxItems?: number;
}) {
  const { t } = useLanguage();
  if (disabled) return null;
  const visible = typeof maxItems === 'number' ? REPLIES.slice(0, maxItems) : REPLIES;
  return (
    <div
      className="flex gap-1.5 overflow-x-auto px-3 py-1.5 noscrollbar shrink-0"
      role="toolbar"
      aria-label={t('Γρήγορες απαντήσεις', 'Quick replies')}
    >
      {visible.map((r) => (
        <button
          key={r.en}
          type="button"
          onClick={() => onSelect(t(r.el, r.en))}
          className="shrink-0 text-xs font-medium px-2.5 py-1 min-h-8 rounded-full bg-ink/[0.05] hover:bg-brand/15 text-ink transition-colors"
        >
          {t(r.el, r.en)}
        </button>
      ))}
    </div>
  );
}
