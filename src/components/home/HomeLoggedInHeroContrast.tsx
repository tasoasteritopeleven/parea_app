import { RefObject, ReactNode } from 'react';
import { useNavigate } from 'react-router-dom';
import { motion } from 'motion/react';
import { Search, MapPin } from 'lucide-react';
import { useLanguage } from '../../lib/i18n';
import { useHomeTheme } from '../../hooks/useHomeTheme';
import { useStore } from '../../store';
import { cn } from '../../lib/utils';
import { HomeReturnLine } from './HomeReturnLine';
import { HomeEventCompareStrip, HomeHeroCompareActions, type HomeHeroCompareProps } from './HomeEventCompare';
import { ConditionsPhotoBackdrop } from '../conditions/ConditionsPhotoBackdrop';
import { useCoverTone } from '../../hooks/useCoverTone';
import { useConditionsCoverTheme } from '../../hooks/useConditionsCoverTheme';
import type { Event } from '../../types';
export interface HomeLoggedInHeroContrastProps {
  greeting: string;
  motivation: string;
  searchQuery: string;
  onSearchChange: (value: string) => void;
  searchRef: RefObject<HTMLDivElement | null>;
  showSearchSuggestions: boolean;
  onSearchFocus: () => void;
  searchDropdown: ReactNode;
  selectedEvent?: Event | null;
  compare?: HomeHeroCompareProps | null;
}

/** Compact/balanced hero for non-Classic Home themes (replaces gradient hero when mode ≠ rich). */
export function HomeLoggedInHeroContrast({
  greeting,
  searchQuery,
  onSearchChange,
  searchRef,
  showSearchSuggestions,
  onSearchFocus,
  searchDropdown,
  selectedEvent = null,
  compare = null,
}: HomeLoggedInHeroContrastProps) {
  const { t } = useLanguage();
  const navigate = useNavigate();
  const h = useHomeTheme();
  const currentUser = useStore((s) => s.currentUser);
  const homeHeroMode = useStore((s) => s.homeHeroMode);
  const coverTone = useCoverTone(selectedEvent);
  const { isPhotoBand } = useConditionsCoverTheme();
  const lightCover = Boolean(selectedEvent) && !isPhotoBand && coverTone === 'light';
  const greetingTone = lightCover ? 'text-ink' : selectedEvent ? 'text-white drop-shadow-[0_1px_2px_rgba(0,0,0,0.7)]' : undefined;
  const coverToggle = Boolean(selectedEvent);

  const firstName = currentUser?.name?.split(' ')[0] || t('φίλε', 'there');

  const searchBlock = (
    <div className="flex flex-col sm:flex-row gap-3 items-stretch sm:items-center">
      <div ref={searchRef} className="relative flex-1 max-w-md overflow-visible">
        <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-3.5 w-3.5 z-10 text-gray-500" />
        <input
          type="search"
          value={searchQuery}
          onChange={(e) => onSearchChange(e.target.value)}
          onFocus={onSearchFocus}
          placeholder={
            compare?.addMode
              ? t('Πρόσθεσε εκδήλωση για σύγκριση', 'Add an event to compare')
              : t('home.hero.search_placeholder', 'Αναζήτηση εμπειριών...')
          }
          className={cn(
            h.heroSearchInput,
            'hero-search-field search-control shadow-soft focus:outline-none w-full',
            homeHeroMode !== 'light' && 'pr-10',
          )}
        />
        {homeHeroMode !== 'light' && (
          <button
            type="button"
            onClick={() => navigate('/nearby')}
            className="absolute right-1.5 top-1/2 -translate-y-1/2 p-1.5 rounded-full text-gray-600 hover:text-gray-900"
            title={t('Εμφάνιση στον χάρτη', 'View on Map')}
            aria-label={t('Εμφάνιση στον χάρτη', 'View on Map')}
          >
            <MapPin className="w-4 h-4" aria-hidden />
          </button>
        )}
        {showSearchSuggestions && searchDropdown}
      </div>
      {homeHeroMode === 'light' ? (
        <button
          type="button"
          onClick={() => navigate('/nearby')}
          className={cn(
            'flex items-center justify-center gap-2 px-3 h-9 rounded-xl border font-bold text-xs transition-all shadow-soft shrink-0',
            h.heroSearchInput,
          )}
          title={t('Άνοιγμα χάρτη', 'Open Map')}
        >
          <MapPin className="w-4 h-4" />
          <span className="hidden sm:inline">{t('Στον Χάρτη', 'On Map')}</span>
        </button>
      ) : (
        <button
          type="button"
          onClick={() => navigate('/help?topic=groups')}
          className={cn(
            'hidden sm:flex items-center justify-center text-xs font-semibold whitespace-nowrap px-2 min-h-9 rounded-lg underline-offset-4 hover:underline opacity-90 hover:opacity-100',
            h.heroStat,
          )}
        >
          {t('home.hero.how_groups', 'Πώς λειτουργούν οι ομάδες')}
        </button>
      )}
    </div>
  );

  return (
    <motion.div
      initial={{ opacity: 0, y: -20 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.6 }}
      className={cn(h.hero, 'flex flex-col gap-4 relative overflow-hidden', selectedEvent && 'p-0')}
      data-hero-cover-tone={selectedEvent ? coverTone : undefined}
    >
      {selectedEvent ? (
        <ConditionsPhotoBackdrop event={selectedEvent} depth="full" tone={coverTone} />
      ) : null}
      {homeHeroMode === 'light' && (
        <div className={cn('relative z-10 space-y-3 md:space-y-5', selectedEvent && 'p-4 md:p-5')}>
          <div className="flex justify-between items-center gap-3">
            <h1 className={cn('text-lg md:text-xl font-bold tracking-tight leading-tight truncate', greetingTone ?? 'text-white')}>
              {t('Γειά σου, ', 'Hello, ')}
              {firstName}!
            </h1>
            <HomeHeroCompareActions compare={compare} weatherSize="sm" showCoverTheme={coverToggle} />
          </div>
          {searchBlock}
          {compare ? <HomeEventCompareStrip compare={compare} /> : null}
        </div>
      )}

      {homeHeroMode === 'balanced' && (
        <div className={cn('relative z-10 space-y-3 md:space-y-5', selectedEvent && 'p-4 md:p-5')}>
          <div className="flex justify-between items-center gap-3">
            <h1 className={cn(h.heroGreeting, 'mb-0 truncate', greetingTone)}>{greeting}</h1>
            <HomeHeroCompareActions compare={compare} weatherSize="sm" showCoverTheme={coverToggle} />
          </div>
          <HomeReturnLine className={cn(h.heroMotivation, 'hidden md:block text-sm')} />
          {searchBlock}
          {compare ? <HomeEventCompareStrip compare={compare} /> : null}
        </div>
      )}

      {!selectedEvent && (
        <div
          className={cn(
            'absolute right-0 top-0 w-[500px] h-[500px] bg-gradient-to-br rounded-full blur-3xl -translate-y-1/4 translate-x-1/4 pointer-events-none',
            h.heroDecor,
          )}
        />
      )}
    </motion.div>
  );
}
