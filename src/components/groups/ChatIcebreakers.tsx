import { useState } from 'react';
import { Lightbulb, Loader2 } from 'lucide-react';
import { useLanguage } from '../../lib/i18n';
import { generateGroupIcebreakers, isGeminiConfigured } from '../../services/gemini';
import { toast } from 'sonner';

interface ChatIcebreakersProps {
  eventTitle: string;
  interests: string[];
  onSuggest: (text: string) => void;
  menuItem?: boolean;
}

export function ChatIcebreakers({ eventTitle, interests, onSuggest, menuItem = false }: ChatIcebreakersProps) {
  const { t, language } = useLanguage();
  const [loading, setLoading] = useState(false);

  const handleClick = async () => {
    if (!isGeminiConfigured()) {
      const fallbacks =
        language === 'el'
          ? [
              'Ποια είναι η αγαπημένη σας στιγμή από παρόμοιες εκδηλώσεις;',
              'Τι σας έφερε εδώ σήμερα;',
              'Έχετε ξαναπάει σε κάτι παρόμοιο;',
            ]
          : [
              'What is your favorite moment from similar events?',
              'What brought you here today?',
              'Have you been to something like this before?',
            ];
      const pick = fallbacks[Math.floor(Math.random() * fallbacks.length)];
      onSuggest(pick);
      toast.message(t('Μια ιδέα για να ξεκινήσει η κουβέντα', 'An idea to get the conversation going'));
      return;
    }

    setLoading(true);
    const ideas = await generateGroupIcebreakers(eventTitle, interests, language);
    setLoading(false);
    if (ideas?.[0]) {
      onSuggest(ideas[0]);
      toast.success(t('Νέα πρόταση από AI', 'New AI suggestion'));
    } else {
      toast.error(t('Δεν ήταν δυνατή η δημιουργία. Δοκίμασε ξανά.', 'Could not generate. Try again.'));
    }
  };

  const label = t('Ιδέα για κουβέντα', 'Conversation starter');
  if (menuItem) {
    return (
      <button
        type="button"
        role="menuitem"
        onClick={handleClick}
        disabled={loading}
        aria-busy={loading || undefined}
        className="flex min-h-9 w-full items-center gap-2 rounded-lg px-3 text-left text-xs font-medium text-ink hover:bg-surface disabled:opacity-50"
      >
        {loading ? <Loader2 className="h-4 w-4 animate-spin" aria-hidden /> : <Lightbulb className="h-4 w-4" aria-hidden />}
        {label}
      </button>
    );
  }
  return (
    <button
      type="button"
      onClick={handleClick}
      disabled={loading}
      className="text-gray-400 hover:text-brand hover:bg-cyan-50 rounded-full transition-colors p-2 min-h-8 min-w-8 flex items-center justify-center disabled:opacity-50"
      title={label}
      aria-label={label}
    >
      {loading ? (
        <Loader2 className="h-5 w-5 animate-spin" />
      ) : (
        <Lightbulb className="h-5 w-5" />
      )}
    </button>
  );
}
