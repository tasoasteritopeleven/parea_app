import { RefObject } from 'react';
import { useNavigate } from 'react-router-dom';
import { motion } from 'motion/react';
import { ShieldCheck, Map as MapIcon, CheckCircle2, Users } from 'lucide-react';
import { useLanguage } from '../../lib/i18n';
import { HOME_TYPO } from '../../lib/typographyTokens';
import type { HomeThemedTokens } from '../../lib/homeThemedTokens';
import { HomeSearchDropdown } from './HomeSearchDropdown';
import { HeroSearchForm } from './HeroSearchForm';
import { HomeEventCompareStrip, HomeHeroAddCompareButton, type HomeHeroCompareProps } from './HomeEventCompare';
import { cn } from '../../lib/utils';
import { ConditionsPhotoBackdrop } from '../conditions/ConditionsPhotoBackdrop';
import { useCoverTone } from '../../hooks/useCoverTone';
import { useConditionsCoverTheme } from '../../hooks/useConditionsCoverTheme';
import type { Event } from '../../types';

export interface HomeRichHeroProps {
  tokens: HomeThemedTokens;
  searchQuery: string;
  onSearchChange: (value: string) => void;
  searchRef: RefObject<HTMLDivElement | null>;
  showSearchSuggestions: boolean;
  onSearchFocus: () => void;
  searchSuggestions: string[];
  onPickSuggestion: (value: string) => void;
  selectedEvent?: Event | null;
  eventMatches?: Event[];
  onPickEvent?: (event: Event) => void;
  compare?: HomeHeroCompareProps | null;
}

/** Rich gradient hero for the themed Home lineage. Colors come from HomeThemedTokens. */
export function HomeRichHero({
  tokens: tok,
  searchQuery,
  onSearchChange,
  searchRef,
  showSearchSuggestions,
  onSearchFocus,
  searchSuggestions,
  onPickSuggestion,
  selectedEvent = null,
  eventMatches = [],
  onPickEvent,
  compare = null,
}: HomeRichHeroProps) {
  const { t } = useLanguage();
  const navigate = useNavigate();
  const coverTone = useCoverTone(selectedEvent);
  const { isPhotoBand } = useConditionsCoverTheme();
  const lightCover = Boolean(selectedEvent) && !isPhotoBand && coverTone === 'light';

  return (
    <motion.div
      initial={{ opacity: 0, y: -20 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.6 }}
      className={cn(tok.heroRoot, 'rounded-2xl relative overflow-hidden flex flex-col gap-4', selectedEvent ? 'p-0' : 'p-4 md:p-5')}
      data-hero-cover-tone={selectedEvent ? coverTone : undefined}
    >
      {selectedEvent ? (
        <ConditionsPhotoBackdrop event={selectedEvent} depth="full" tone={coverTone} />
      ) : null}
      <div className={cn('relative z-10 flex-1 w-full', selectedEvent && 'p-4 md:p-5', lightCover && 'text-ink')}>
        <div className="flex items-start justify-between gap-3">
          <div className={cn(tok.heroBadge, 'hidden md:inline-flex mb-4', HOME_TYPO.heroBadge)}>
            {t('home.hero.badge', 'Νεος τροπος εξοδου')}
          </div>
          <HomeHeroAddCompareButton compare={compare} showCoverTheme={Boolean(selectedEvent)} />
        </div>
        <h1 className={cn(HOME_TYPO.heroTitle, 'mb-3 md:mb-4 max-w-2xl')}>
          {t('home.hero.title1', 'Βρες παρέα για τις')}{' '}
          <span className={cn('text-transparent bg-clip-text bg-gradient-to-r', tok.heroTitleAccent)}>
            {t('home.hero.title2', 'εμπειρίες')}
          </span>{' '}
          {t('home.hero.title3', 'που ήδη θέλεις να ζήσεις.')}
        </h1>
        <div className={cn('hidden md:flex flex-wrap items-center gap-x-4 gap-y-3 mb-4', tok.heroStats, HOME_TYPO.heroStats)}>
          <span className="flex items-center gap-1.5">
            <Users className={cn('w-3.5 h-3.5', tok.heroStatIcon)} />{' '}
            {t('home.hero.stat1', 'Μικρες ομαδες')}
          </span>
          <span className={tok.heroStatDot}>•</span>
          <span className="flex items-center gap-1.5">
            <ShieldCheck className={cn('w-3.5 h-3.5', tok.heroStatIcon)} />{' '}
            {t('home.hero.stat2', 'Επαληθευμενη συμμετοχη')}
          </span>
          <span className={tok.heroStatDot}>•</span>
          <span className="flex items-center gap-1.5">
            <MapIcon className={cn('w-3.5 h-3.5', tok.heroStatIcon)} />{' '}
            {t('home.hero.stat3', 'Δημοσια σημεια')}
          </span>
          <span className={tok.heroStatDot}>•</span>
          <span className="flex items-center gap-1.5">
            <CheckCircle2 className={cn('w-3.5 h-3.5', tok.heroStatIcon)} />{' '}
            {t('Ιδιωτικες αναφορες', 'Private reports')}
          </span>
        </div>

        {/* Search-primary: map as an icon affordance, help as a quiet text link */}
        <div className="flex gap-3 items-center flex-wrap">
          <HeroSearchForm
            searchRef={searchRef}
            value={searchQuery}
            onChange={onSearchChange}
            onFocus={onSearchFocus}
            placeholder={
              compare?.addMode
                ? t('Πρόσθεσε εκδήλωση για σύγκριση', 'Add an event to compare')
                : t('home.hero.search_placeholder', 'Αναζήτηση εκδήλωσης ή περιοχής')
            }
            showMapPin
            className="min-w-[12rem]"
          >
            <HomeSearchDropdown
              popularSuggestions={searchSuggestions}
              onPick={onPickSuggestion}
              show={showSearchSuggestions}
              searchQuery={searchQuery}
              eventMatches={eventMatches}
              onPickEvent={onPickEvent}
            />
          </HeroSearchForm>
          <button
            type="button"
            onClick={() => navigate('/help?topic=groups')}
            className={cn(
              'text-xs font-semibold underline underline-offset-2 whitespace-nowrap',
              tok.heroSubtitle,
            )}
          >
            {t('home.hero.how_groups', 'Πώς λειτουργούν οι ομάδες')}
          </button>
        </div>
        {compare ? <HomeEventCompareStrip compare={compare} /> : null}
      </div>
      {!selectedEvent && (
        <>
          <div className={cn('absolute right-0 top-0 w-[500px] h-[500px] bg-gradient-to-br rounded-full blur-3xl -translate-y-1/4 translate-x-1/4 pointer-events-none', tok.heroOrb1)} />
          {tok.heroOrb2 && (
            <div className={cn('absolute left-0 bottom-0 w-[300px] h-[300px] bg-gradient-to-tr rounded-full blur-3xl translate-y-1/3 -translate-x-1/4 pointer-events-none', tok.heroOrb2)} />
          )}
        </>
      )}
    </motion.div>
  );
}
