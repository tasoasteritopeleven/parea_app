import { useEffect, useMemo, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import {
  ArrowRight,
  Bookmark,
  CalendarClock,
  CalendarX,
  Map as MapIcon,
  MessageSquare,
  Search,
  SlidersHorizontal,
  Users,
  X,
} from 'lucide-react';
import { useStore } from '../../store';
import { useLanguage } from '../../lib/i18n';
import { useHomePageController } from '../../hooks/useHomePageController';
import { useNextNight } from '../../hooks/useNextNight';
import { useCategoryLabel } from '../../hooks/useCategoryLabel';
import { HOME_CATEGORIES } from '../../lib/homeFeedConstants';
import { getHomeCategoryTranslations } from '../../lib/homeCategoryLabels';

const MINIMAL_CORE_CATEGORIES = [
  'All',
  'Live Music',
  'Cinema',
  'Food & Drink',
  'Exhibitions',
  'Social',
] as const;
import { HomeSearchDropdown } from './HomeSearchDropdown';
import { HomeMobileFilterSheet } from './HomeMobileFilterSheet';
import { EventCoverImg } from '../common/EventCoverImg';
import { EventCardSkeleton } from '../common/Skeleton';
import { EmptyState } from '../common/EmptyState';
import { EventConditionsChip } from '../conditions/EventConditionsChip';
import { PersonAvatar } from '../wall/PersonAvatar';
import { cn } from '../../lib/utils';
import { formatPlanWhen } from '../../lib/dateLocale';
import { formatLocationArea, formatEventPrice } from '../../lib/eventDisplay';
import { getEventGroupProgress } from '../../lib/groupUtils';
import { eventStartMs } from '../../store/outingsSlice';
import { formatCountdown } from '../../lib/countdown';
import { FEEDBACK_MOODS, pendingFeedbackEvents } from '../../lib/feedbackDue';
import {
  APP_TYPO,
  EVENT_CARD_TYPO,
  HOME_TYPO,
  PLANS_TYPO,
  SHELL_TYPO,
} from '../../lib/typographyTokens';
import { toast } from 'sonner';

export default function HomeMinimal() {
  const navigate = useNavigate();
  const { language } = useLanguage();
  const categoryLabel = useCategoryLabel();
  const ctrl = useHomePageController();
  const nextNight = useNextNight();
  const allEvents = useStore((s) => s.events);
  const groups = useStore((s) => s.groups);
  const users = useStore((s) => s.users);
  const currentUser = useStore((s) => s.currentUser);
  const savedEvents = useStore((s) => s.savedEvents) || [];
  const toggleSavedEvent = useStore((s) => s.toggleSavedEvent);
  const feedbackSubmitted = useStore((s) => s.feedbackSubmitted);
  const submitFeedback = useStore((s) => s.submitFeedback);
  const [now, setNow] = useState(() => Date.now());
  const [dismissedFeedbackEventId, setDismissedFeedbackEventId] = useState<string | null>(null);

  useEffect(() => {
    const id = window.setInterval(() => setNow(Date.now()), 60_000);
    return () => window.clearInterval(id);
  }, []);

  const {
    t,
    feedType,
    setFeedType,
    showSearchSuggestions,
    setShowSearchSuggestions,
    filterSheetOpen,
    setFilterSheetOpen,
    seekingHostOnly,
    setSeekingHostOnly,
    visibleEvents,
    shownEvents,
    hasMoreEvents,
    loadMoreEvents,
    quietReveal,
    filterBadgeCount,
    searchRef,
    loadMoreRef,
    seekingHostEvents,
    feed,
    searchSuggestions,
    handleClearAll,
    searchQuery,
    handleSearchChange,
  } = ctrl;

  const {
    activeCategory,
    setActiveCategory,
    tagFilter,
    setTagFilter,
    priceFilter,
    setPriceFilter,
    dateFilter,
    setDateFilter,
    safetyFilter,
    setSafetyFilter,
    radiusFilter,
    setRadiusFilter,
    sortParam,
    setSortParam,
    hasActiveFilters,
    activeMood,
    handleSelectMood,
    schedule,
    setSchedule,
    isLoading,
    isError,
    refetch,
  } = feed;

  const categoryTranslations = getHomeCategoryTranslations(t);
  const minimalVisibleCategories = useMemo(() => {
    const base: string[] = [...MINIMAL_CORE_CATEGORIES];
    if (
      activeCategory &&
      !base.includes(activeCategory) &&
      (HOME_CATEGORIES as readonly string[]).includes(activeCategory)
    ) {
      base.splice(1, 0, activeCategory);
    }
    return base;
  }, [activeCategory]);
  const nextNightStart = nextNight ? eventStartMs(nextNight.event) : null;
  const nextNightCountdown =
    nextNightStart === null ? t('Σύντομα', 'Soon') : formatCountdown(nextNightStart, now, language);

  const nextNightCrew = useMemo(() => {
    if (!nextNight?.group) return [];
    const memberIds = nextNight.group.members.filter((id) => id !== currentUser?.id);
    return memberIds
      .map((id) => users.find((u) => u.id === id))
      .filter((u): u is NonNullable<typeof u> => Boolean(u))
      .slice(0, 3);
  }, [nextNight, users, currentUser?.id]);

  // Peak-End closure loop: surface at most 1 quiet 1-tap feedback card for an unreviewed past outing
  const dueFeedbackEvent = useMemo(() => {
    if (!currentUser) return null;
    const due = pendingFeedbackEvents({
      events: allEvents,
      groups,
      userId: currentUser.id,
      feedbackSubmitted,
      now: new Date(now),
    });
    const candidate = due[0] ?? null;
    if (!candidate || candidate.id === dismissedFeedbackEventId) return null;
    return candidate;
  }, [currentUser, allEvents, groups, feedbackSubmitted, now, dismissedFeedbackEventId]);

  return (
    <div className="mx-auto max-w-6xl space-y-6 sm:space-y-7 pb-24 md:pb-10">
      {/* 1. Ultra-Compact Single-Row Next Night Strip (~54px — atmospheric glass rim, keeps Event #1 above the fold) */}
      {nextNight && (
        <div className="minimal-hero-surface rounded-2xl px-3.5 py-2 flex items-center justify-between gap-2.5 min-h-[54px]">
          <button
            type="button"
            onClick={() => navigate(nextNight.path)}
            className="flex min-w-0 flex-1 items-center gap-2.5 text-left"
          >
            {nextNightCrew.length > 0 ? (
              <div className="flex -space-x-2 shrink-0">
                {nextNightCrew.map((u) => (
                  <PersonAvatar
                    key={u.id}
                    user={u}
                    size="sm"
                    className="h-7 w-7 ring-2 ring-surface-raised"
                  />
                ))}
              </div>
            ) : (
              <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-xl bg-accent/15 text-accent">
                <CalendarClock className="h-4 w-4 stroke-[1.6]" aria-hidden />
              </span>
            )}
            <div className="min-w-0 flex-1">
              <div className="flex items-center gap-1.5 text-xs font-bold text-accent-strong tabular-nums leading-tight">
                <span className="shrink-0">{nextNightCountdown}</span>
                <span aria-hidden className="text-ink-muted">·</span>
                <span className="truncate text-ink-muted font-medium">
                  {formatPlanWhen(nextNight.event.date, nextNight.event.time, language)}
                </span>
              </div>
              <p className={cn(PLANS_TYPO.nextTitle, 'text-ink leading-tight mt-0.5')}>
                {nextNight.event.title}
              </p>
            </div>
          </button>

          <div className="flex shrink-0 items-center gap-1.5">
            {nextNight.group && (
              <button
                type="button"
                onClick={() => navigate(`/chat/${nextNight.group!.id}`)}
                aria-label={t('Συνομιλία παρέας', 'Group chat')}
                title={t('Συνομιλία παρέας', 'Group chat')}
                className={cn(
                  'inline-flex h-8 w-8 sm:w-auto sm:px-2.5 items-center justify-center gap-1.5 rounded-xl bg-surface-raised/90 text-ink hover:bg-surface-raised transition-colors',
                  APP_TYPO.btn,
                )}
              >
                <MessageSquare className="h-3.5 w-3.5 text-ink-muted" aria-hidden />
                <span className="hidden sm:inline">{t('Συνομιλία', 'Chat')}</span>
              </button>
            )}
            <button
              type="button"
              onClick={() => navigate(nextNight.path)}
              className={cn(
                'inline-flex h-8 items-center gap-1 rounded-xl bg-accent px-2.5 sm:px-3 text-accent-fg hover:bg-accent-strong transition-colors',
                APP_TYPO.btn,
              )}
            >
              <span>{t('Πλάνο', 'Plan')}</span>
              <ArrowRight className="h-3.5 w-3.5" aria-hidden />
            </button>
          </div>
        </div>
      )}

      {/* 2. Above-the-Fold Unified Search, Filter & Feed Controls */}
      <section className="space-y-3.5 sm:space-y-4">
        <div className="flex items-center justify-between gap-2">
          <h1 className={cn(HOME_TYPO.heroTitle, 'text-ink')}>
            {t('Ανακάλυψε παρέες', 'Discover outings')}
          </h1>

          <div className="inline-flex shrink-0 items-center rounded-xl bg-ink/[0.05] p-0.5">
            <button
              type="button"
              onClick={() => setFeedType('For You')}
              className={cn(
                HOME_TYPO.feedTab,
                'rounded-lg px-2.5 py-1 transition-all',
                feedType === 'For You' ? 'bg-surface-raised text-ink shadow-soft' : 'font-medium text-ink-muted hover:text-ink',
              )}
            >
              {t('Για σένα', 'For you')}
            </button>
            <button
              type="button"
              onClick={() => setFeedType('Discover')}
              className={cn(
                HOME_TYPO.feedTab,
                'rounded-lg px-2.5 py-1 transition-all',
                feedType === 'Discover' ? 'bg-surface-raised text-ink shadow-soft' : 'font-medium text-ink-muted hover:text-ink',
              )}
            >
              {t('Όλες', 'All')}
            </button>
          </div>
        </div>

        {/* Single compact search + Filter + Map bar */}
        <div className="flex items-center gap-2">
          <div ref={searchRef} className="relative flex-1 min-w-0">
            <Search
              className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-ink-muted"
              aria-hidden
            />
            <input
              type="text"
              value={searchQuery}
              onFocus={() => setShowSearchSuggestions(true)}
              onChange={(e) => handleSearchChange(e.target.value)}
              placeholder={t('Αναζήτηση εξόδου ή περιοχής…', 'Search event or area…')}
              aria-label={t('Αναζήτηση εκδηλώσεων', 'Search events')}
              className="search-control h-10 sm:h-11 w-full rounded-2xl border border-border bg-surface-raised pl-10 pr-9 text-ink placeholder:text-ink-muted focus:border-accent focus:outline-none focus:ring-2 focus:ring-accent/20"
            />
            {searchQuery && (
              <button
                type="button"
                onClick={() => handleSearchChange('')}
                aria-label={t('Καθαρισμός αναζήτησης', 'Clear search')}
                className="absolute right-1.5 top-1/2 -translate-y-1/2 flex h-8 w-8 items-center justify-center rounded-full text-ink-muted hover:text-ink"
              >
                <X className="h-4 w-4" aria-hidden />
              </button>
            )}
            <HomeSearchDropdown
              popularSuggestions={searchSuggestions}
              onPick={(s) => {
                handleSearchChange(s);
                setShowSearchSuggestions(false);
              }}
              show={showSearchSuggestions}
              searchQuery={searchQuery}
            />
          </div>

          <button
            type="button"
            onClick={() => setFilterSheetOpen(true)}
            aria-label={t('Φίλτρα', 'Filters')}
            className={cn(
              APP_TYPO.btn,
              'inline-flex h-10 sm:h-11 shrink-0 items-center gap-1.5 rounded-2xl px-3 sm:px-3.5 transition-colors',
              filterBadgeCount > 0
                ? 'bg-accent-soft text-accent-strong'
                : 'bg-ink/[0.05] text-ink hover:bg-ink/[0.09]',
            )}
          >
            <SlidersHorizontal className="h-4 w-4" aria-hidden />
            <span className="hidden sm:inline">{t('Φίλτρα', 'Filters')}</span>
            {filterBadgeCount > 0 && (
              <span
                className={cn(
                  SHELL_TYPO.badge,
                  'inline-flex h-5 min-w-5 items-center justify-center rounded-full bg-accent px-1.5 text-accent-fg tabular-nums',
                )}
              >
                {filterBadgeCount}
              </span>
            )}
          </button>

          <button
            type="button"
            onClick={() => navigate('/nearby')}
            aria-label={t('Χάρτης & τοπικές ομάδες', 'Map & local groups')}
            title={t('Χάρτης & τοπικές ομάδες', 'Map & local groups')}
            className={cn(
              APP_TYPO.btn,
              'inline-flex h-10 w-10 sm:h-11 sm:w-auto sm:px-3.5 shrink-0 items-center justify-center gap-1.5 rounded-2xl bg-ink/[0.05] text-ink hover:bg-ink/[0.09] transition-colors',
            )}
          >
            <MapIcon className="h-4 w-4 text-ink-muted" aria-hidden />
            <span className="hidden sm:inline">{t('Χάρτης', 'Map')}</span>
          </button>
        </div>

        {/* Curated core category chips + More trigger (all 21 categories remain inside Filters sheet) */}
        <div className="flex items-center gap-1.5 overflow-x-auto noscrollbar pb-0.5 pr-6 sm:pr-0 max-w-full [mask-image:linear-gradient(to_right,black_88%,transparent)] sm:[mask-image:none]">
          {minimalVisibleCategories.map((cat) => {
            const active = activeCategory === cat;
            return (
              <button
                key={cat}
                type="button"
                onClick={() => setActiveCategory(active && cat !== 'All' ? 'All' : cat)}
                className={cn(
                  HOME_TYPO.filterChip,
                  'shrink-0 rounded-full px-3.5 transition-colors whitespace-nowrap',
                  active
                    ? 'bg-ink text-surface font-bold'
                    : 'bg-ink/[0.045] text-ink-muted hover:text-ink hover:bg-ink/[0.08]',
                )}
              >
                {categoryTranslations[cat] ?? cat}
              </button>
            );
          })}
          <button
            type="button"
            onClick={() => setFilterSheetOpen(true)}
            className={cn(
              HOME_TYPO.filterChip,
              'shrink-0 rounded-full px-3 text-ink-muted hover:text-ink hover:bg-ink/[0.07] transition-colors whitespace-nowrap',
            )}
          >
            + {t('Περισσότερες', 'More')}
          </button>
        </div>

        {hasActiveFilters && (
          <div className="flex items-center justify-between gap-2 text-xs text-ink-muted">
            <span className="tabular-nums font-medium">
              {t(`${shownEvents.length} αποτελέσματα`, `${shownEvents.length} results`)}
            </span>
            <button
              type="button"
              onClick={handleClearAll}
              className="font-semibold text-accent-strong hover:underline"
            >
              {t('Καθαρισμός φίλτρων', 'Clear filters')}
            </button>
          </div>
        )}
      </section>

      {/* 4. Clean Editorial Grid with Human Social Proof */}
      {isLoading ? (
        <div className="grid grid-cols-1 gap-5 sm:gap-6 sm:grid-cols-2 lg:grid-cols-3">
          {Array.from({ length: 6 }).map((_, i) => (
            <EventCardSkeleton key={`min-sk-${i}`} />
          ))}
        </div>
      ) : isError ? (
        <div className="rounded-2xl border border-border bg-surface-raised p-8 text-center">
          <p className="text-sm font-medium text-ink-muted mb-3">
            {t('Δεν φορτώθηκαν οι εκδηλώσεις.', 'Could not load events.')}
          </p>
          <button
            type="button"
            onClick={() => void refetch()}
            className="rounded-xl bg-accent px-4 py-2 text-xs font-semibold text-accent-fg"
          >
            {t('Δοκίμασε ξανά', 'Try again')}
          </button>
        </div>
      ) : shownEvents.length === 0 ? (
        <EmptyState
          icon={CalendarX}
          title={t('Δεν βρέθηκαν εκδηλώσεις', 'No matching events')}
          actionLabel={hasActiveFilters ? t('Καθαρισμός φίλτρων', 'Clear filters') : t('Δημιουργία εκδήλωσης', 'Create event')}
          onAction={hasActiveFilters ? handleClearAll : () => navigate('/create')}
          className="py-10"
        />
      ) : (
        <>
          <div className="grid grid-cols-1 gap-5 sm:gap-6 sm:grid-cols-2 lg:grid-cols-3">
            {visibleEvents.map((ev, idx) => {
              const saved = savedEvents.includes(ev.id);
              const progress = getEventGroupProgress(ev, groups);
              const activeGroups = groups.filter((g) => g.eventId === ev.id && g.status !== 'cancelled');
              const attendeeIds = Array.from(new Set(activeGroups.flatMap((g) => g.members)));
              const attendeeUsers = attendeeIds
                .map((id) => users.find((u) => u.id === id))
                .filter((u): u is NonNullable<typeof u> => Boolean(u));
              const goingCount = attendeeIds.length;
              const myGroup = currentUser
                ? activeGroups.find((g) => g.members.includes(currentUser.id))
                : null;
              const priceText = formatEventPrice(ev, language);
              const whenWhereText = [
                formatPlanWhen(ev.date, ev.time, language),
                formatLocationArea(ev.locationArea, language),
              ]
                .filter(Boolean)
                .join(' · ');

              const cardEl = (
                <article
                  key={ev.id}
                  onClick={() => navigate(`/events/${ev.id}`)}
                  className="nakamas-card group cursor-pointer overflow-hidden rounded-2xl border border-border/80 bg-surface-raised transition-[box-shadow,border-color] hover:border-[var(--minimal-rim-strong)] hover:shadow-soft flex flex-col"
                >
                  {/* Clean cover photo — 1 frosted category label + 1 bookmark icon */}
                  <div className="relative h-44 sm:h-48 w-full overflow-hidden bg-surface">
                    <EventCoverImg
                      event={ev}
                      className="h-full w-full object-cover transition-transform duration-300 group-hover:scale-[1.02]"
                    />
                    <span
                      className={cn(
                        EVENT_CARD_TYPO.badge,
                        'pointer-events-none absolute left-3 top-3 rounded-full bg-black/45 px-2.5 py-1.5 text-white backdrop-blur-md',
                      )}
                    >
                      {categoryLabel(ev.category)}
                    </span>
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        toggleSavedEvent(ev.id);
                        toast.success(
                          saved
                            ? t('Αφαιρέθηκε από τα αποθηκευμένα', 'Removed from saved')
                            : t('Αποθηκεύτηκε', 'Saved'),
                        );
                      }}
                      aria-label={saved ? t('Αφαίρεση από αποθηκευμένα', 'Remove bookmark') : t('Αποθήκευση', 'Save event')}
                      aria-pressed={saved}
                      className="absolute right-3 top-3 flex h-9 w-9 items-center justify-center rounded-full bg-black/40 text-white backdrop-blur-md transition-colors hover:bg-black/60"
                    >
                      <Bookmark className={cn('h-4 w-4', saved && 'fill-white')} aria-hidden />
                    </button>
                  </div>

                  {/* Clean chunked hierarchy: Title+Price -> When+Area -> Human Social Proof -> Footer */}
                  <div className="flex flex-1 flex-col gap-2.5 p-4 sm:p-5">
                    <div className="flex items-start justify-between gap-2.5">
                      <h2 className={cn(EVENT_CARD_TYPO.title, 'text-ink line-clamp-2 min-w-0')}>
                        <Link
                          to={`/events/${ev.id}`}
                          onClick={(e) => e.stopPropagation()}
                          className="hover:underline focus-visible:outline-none"
                        >
                          {ev.title}
                        </Link>
                      </h2>
                      {priceText && (
                        <span
                          className={cn(
                            EVENT_CARD_TYPO.dateBadge,
                            'shrink-0 rounded-lg bg-ink/[0.055] px-2.5 py-0.5 text-ink tabular-nums',
                          )}
                        >
                          {priceText}
                        </span>
                      )}
                    </div>

                    <p className={cn(EVENT_CARD_TYPO.meta, 'text-ink-muted tabular-nums truncate')}>
                      {whenWhereText}
                    </p>

                    {/* Self-explanatory human social proof row */}
                    <div className="flex items-center gap-2 pt-0.5 min-h-[24px]">
                      {attendeeUsers.length > 0 ? (
                        <div className="flex -space-x-1.5 shrink-0">
                          {attendeeUsers.slice(0, 3).map((u) => (
                            <PersonAvatar
                              key={u.id}
                              user={u}
                              size="sm"
                              className="h-6 w-6 text-2xs ring-2 ring-surface-raised"
                            />
                          ))}
                        </div>
                      ) : (
                        <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-accent-soft text-accent-strong">
                          <Users className="h-3.5 w-3.5" aria-hidden />
                        </span>
                      )}
                      <p className="card-copy font-medium text-ink/75 truncate">
                        {goingCount > 0
                          ? goingCount === 1
                            ? t('1 Nakama πάει', '1 Nakama going')
                            : t(`${goingCount} Nakamas πάνε`, `${goingCount} Nakamas going`)
                          : ev.isPlatformEvent && !activeGroups.some((g) => Boolean(g.hostId))
                            ? t('Αναζητείται διοργανωτής', 'Host needed')
                            : ev.maxParticipants
                              ? t(`Γίνε η 1η παρέα · έως ${ev.maxParticipants} άτομα`, `Be 1st group · up to ${ev.maxParticipants}`)
                              : t('Γίνε η 1η παρέα', 'Be the 1st group')}
                        {progress.spotsLeft === 0
                          ? ` · ${t('Πλήρης', 'Full')}`
                          : goingCount > 0 && progress.spotsLeft > 0
                            ? ` · ${t(`${progress.spotsLeft} θέσεις`, `${progress.spotsLeft} spots`)}`
                            : ''}
                      </p>
                    </div>

                    <div
                      className="mt-auto flex items-center justify-between gap-2 pt-1.5"
                      onClick={(e) => e.stopPropagation()}
                    >
                      <EventConditionsChip
                        event={ev}
                        withinDays={16}
                        requireForecast
                        className="!min-h-7 !border-transparent !bg-transparent !px-1 text-ink-muted hover:!bg-ink/[0.05] hover:text-ink font-medium"
                      />
                      {myGroup ? (
                        <button
                          type="button"
                          onClick={() => navigate(`/night/${myGroup.id}`)}
                          className={cn(
                            EVENT_CARD_TYPO.cta,
                            'ml-auto inline-flex min-h-8 items-center gap-1 rounded-xl px-2 text-accent-strong hover:bg-accent-soft transition-colors',
                          )}
                        >
                          {t('Η βραδιά μας', 'Our night')}
                          <ArrowRight className="h-3.5 w-3.5" aria-hidden />
                        </button>
                      ) : (
                        <Link
                          to={`/events/${ev.id}`}
                          className={cn(
                            EVENT_CARD_TYPO.cta,
                            'ml-auto inline-flex min-h-8 items-center gap-1 text-accent-strong hover:underline',
                          )}
                        >
                          {t('Δες παρέα', 'See group')}
                          <ArrowRight className="h-3.5 w-3.5 transition-transform group-hover:translate-x-0.5" aria-hidden />
                        </Link>
                      )}
                    </div>
                  </div>
                </article>
              );

              const feedbackAfterDesktop =
                Boolean(dueFeedbackEvent) && visibleEvents.length >= 3 && idx === 2;
              const feedbackAfterMobileTablet =
                Boolean(dueFeedbackEvent) &&
                ((visibleEvents.length >= 3 && idx === 1) ||
                  (visibleEvents.length < 3 && idx === visibleEvents.length - 1));

              if (!feedbackAfterMobileTablet && !feedbackAfterDesktop) return cardEl;

              const renderFeedbackStrip = (visibilityClass: string) =>
                dueFeedbackEvent ? (
                  <div
                    role="region"
                    aria-label={t('Αξιολόγηση εμπειρίας', 'Event feedback')}
                    className={cn(
                      'col-span-full rounded-2xl border border-border/80 bg-surface-raised px-4 py-3 flex-col sm:flex-row sm:items-center sm:justify-between gap-2.5 shadow-soft',
                      visibilityClass,
                    )}
                  >
                    <div className="flex items-start justify-between gap-2 min-w-0 sm:flex-1">
                      <div className="min-w-0 flex-1">
                        <p className={cn(APP_TYPO.bannerBody, 'text-ink-muted')}>{t('Πώς πέρασες;', 'How did it go?')}</p>
                        <p className={cn(APP_TYPO.bannerTitle, 'truncate text-ink')}>{dueFeedbackEvent.title}</p>
                      </div>
                      <button
                        type="button"
                        onClick={() => setDismissedFeedbackEventId(dueFeedbackEvent.id)}
                        aria-label={t('Κλείσιμο', 'Dismiss')}
                        className="sm:hidden inline-flex h-7 w-7 shrink-0 items-center justify-center rounded-full text-ink-muted hover:text-ink hover:bg-ink/[0.05]"
                      >
                        <X className="h-3.5 w-3.5" aria-hidden />
                      </button>
                    </div>
                    <div className="flex items-center gap-1.5 flex-wrap">
                      {FEEDBACK_MOODS.slice(0, 3).map((m) => (
                        <button
                          key={m.id}
                          type="button"
                          onClick={() => {
                            submitFeedback({
                              eventId: dueFeedbackEvent.id,
                              overallRating: m.stars,
                              vibeRating: m.stars,
                              mood: m.id,
                              comment: '',
                              submittedAt: new Date().toISOString(),
                              wouldGoAgain: m.stars >= 4,
                            });
                            toast.success(t('Ευχαριστούμε! Καταχωρήθηκε ✓', 'Thanks! Feedback saved ✓'));
                          }}
                          className={cn(
                            APP_TYPO.btn,
                            'inline-flex h-8 items-center gap-1 rounded-full border border-border bg-surface px-2.5 text-ink hover:border-accent hover:bg-accent-soft/50 transition-colors',
                          )}
                        >
                          <span aria-hidden>{m.emoji}</span>
                          <span>{t(m.el, m.en)}</span>
                        </button>
                      ))}
                      <button
                        type="button"
                        onClick={() => setDismissedFeedbackEventId(dueFeedbackEvent.id)}
                        aria-label={t('Κλείσιμο', 'Dismiss')}
                        className="hidden sm:inline-flex h-8 w-8 items-center justify-center rounded-full text-ink-muted hover:text-ink hover:bg-ink/[0.05]"
                      >
                        <X className="h-3.5 w-3.5" aria-hidden />
                      </button>
                    </div>
                  </div>
                ) : null;

              return (
                <div key={`wrap-${ev.id}`} className="contents">
                  {cardEl}
                  {feedbackAfterMobileTablet &&
                    renderFeedbackStrip(visibleEvents.length >= 3 ? 'flex lg:hidden' : 'flex')}
                  {feedbackAfterDesktop && renderFeedbackStrip('hidden lg:flex')}
                </div>
              );
            })}
          </div>

          {hasMoreEvents && (
            <div ref={loadMoreRef} className="flex justify-center pt-2">
              <button
                type="button"
                onClick={loadMoreEvents}
                className="rounded-xl border border-border bg-surface-raised px-5 py-2.5 text-xs font-semibold text-ink hover:bg-ink/[0.04]"
              >
                {t('Περισσότερες εκδηλώσεις', 'Load more events')}
              </button>
            </div>
          )}
        </>
      )}

      {/* Full-capability filter sheet so NO filtering feature is lost */}
      <HomeMobileFilterSheet
        open={filterSheetOpen}
        onClose={() => setFilterSheetOpen(false)}
        activeCount={filterBadgeCount}
        onClear={handleClearAll}
        priceFilter={priceFilter}
        setPriceFilter={setPriceFilter}
        dateFilter={dateFilter}
        setDateFilter={setDateFilter}
        radiusFilter={radiusFilter}
        setRadiusFilter={setRadiusFilter}
        safetyFilter={safetyFilter}
        setSafetyFilter={setSafetyFilter}
        sortParam={sortParam}
        setSortParam={setSortParam}
        seekingHostOnly={seekingHostOnly}
        onToggleSeekingHostOnly={() => setSeekingHostOnly((v) => !v)}
        showSeekingHostChip={seekingHostEvents.length > 0}
        activeCategory={activeCategory}
        setActiveCategory={setActiveCategory}
        tagFilter={tagFilter}
        setTagFilter={setTagFilter}
        activeMood={activeMood}
        onSelectMood={handleSelectMood}
        schedule={schedule}
        setSchedule={setSchedule}
        quietReveal={quietReveal}
      />
    </div>
  );
}
