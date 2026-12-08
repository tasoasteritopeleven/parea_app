import type { ReactNode, RefObject } from 'react';
import { useNavigate } from 'react-router-dom';
import { MapPin, Search } from 'lucide-react';
import { useLanguage } from '../../lib/i18n';
import { cn } from '../../lib/utils';

/** White-fill greeting search chrome (not theme glass). */
export const HERO_SEARCH_FIELD_CLASS =
  'hero-search-field search-control h-9 w-full rounded-2xl border border-white/85 bg-white pl-9 text-ink shadow-soft placeholder:text-gray-600 focus:outline-none focus:ring-2 focus:ring-black/10';

export interface HeroSearchFormProps {
  searchRef: RefObject<HTMLDivElement | null>;
  value: string;
  onChange: (value: string) => void;
  onFocus: () => void;
  placeholder: string;
  showMapPin?: boolean;
  className?: string;
  children?: ReactNode;
}

/** In-widget greeting search: white form, dark text, autocomplete as children. */
export function HeroSearchForm({
  searchRef,
  value,
  onChange,
  onFocus,
  placeholder,
  showMapPin = false,
  className,
  children,
}: HeroSearchFormProps) {
  const { t } = useLanguage();
  const navigate = useNavigate();

  return (
    <div ref={searchRef} className={cn('relative flex-1 max-w-md overflow-visible', className)}>
      <form
        role="search"
        data-hero-search-form=""
        onSubmit={(event) => event.preventDefault()}
        className="relative"
      >
        <Search
          className="pointer-events-none absolute left-3 top-1/2 z-10 h-3.5 w-3.5 -translate-y-1/2 text-gray-500"
          aria-hidden
        />
        <input
          type="search"
          value={value}
          onChange={(event) => onChange(event.target.value)}
          onFocus={onFocus}
          placeholder={placeholder}
          aria-label={placeholder}
          className={cn(HERO_SEARCH_FIELD_CLASS, showMapPin && 'pr-10')}
        />
        {showMapPin && (
          <button
            type="button"
            onClick={() => navigate('/nearby')}
            className="absolute right-1.5 top-1/2 -translate-y-1/2 rounded-full p-1.5 text-gray-600 hover:text-gray-900"
            title={t('Εμφάνιση στον χάρτη', 'View on Map')}
            aria-label={t('Εμφάνιση στον χάρτη', 'View on Map')}
          >
            <MapPin className="h-4 w-4" aria-hidden />
          </button>
        )}
      </form>
      {children}
    </div>
  );
}
