/**
 * Shared Home feed controller — one place for filters/search/feed state so
 * HomeClassic and HomeThemedPageBody cannot drift on loyalty wiring.
 */
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useHomeExternalEvents } from './useHomeExternalEvents';
import { useHomeEventFeed } from './useHomeEventFeed';
import { useHomeScrollToFilters } from './useHomeScrollToFilters';
import { useStoryEvents } from './useStoryEvents';
import { getDefaultHomeSearchSuggestions } from '../lib/homeSearchSuggestions';
import { resolveHomeHeroEvent, suggestHomeEvents } from '../lib/homeEventAutocomplete';
import {
  MAX_PINNED_HERO_EVENTS,
  pinHeroEventId,
  resolvePinnedHeroEvents,
  unpinHeroEventId,
} from '../lib/homeEventCompare';
import { matchesHomeSearchQuery } from '../lib/homeSearchMatch';
import { useLanguage } from '../lib/i18n';
import type { Event } from '../types';
import { DESKTOP_DOCK_QUERY, useMediaQuery } from './useMediaQuery';
import { eventMatchesSchedule, isScheduleFilterActive } from '../lib/homeScheduleFilter';
import { isEventPast } from '../lib/eventDisplay';
import { useStore } from '../store';
import { partitionQuietCatalog, storiesWithoutFeedDupes } from '../lib/quietCatalog';
import {
  quietRevealActiveCount,
  type QuietRevealFilterState,
} from '../lib/quietRevealCopy';

const HOME_FEED_PAGE_SIZE = 6;

export function useHomePageController() {
  const { t, language } = useLanguage();
  const [feedType, setFeedType] = useState<'For You' | 'Discover'>('For You');
  const [showSearchSuggestions, setShowSearchSuggestions] = useState(false);
  const [pinnedEventIds, setPinnedEventIds] = useState<string[]>([]);
  const [addCompareMode, setAddCompareMode] = useState(false);
  const [peekEventId, setPeekEventId] = useState<string | null>(null);
  const [conditionsOpen, setConditionsOpen] = useState(false);
  const [filterSheetOpen, setFilterSheetOpen] = useState(false);
  const [filtersExpanded, setFiltersExpanded] = useState(false);
  const isDesktopFilters = useMediaQuery(DESKTOP_DOCK_QUERY);
  const [seekingHostOnly, setSeekingHostOnly] = useState(false);
  const [visibleEventsCount, setVisibleEventsCount] = useState(HOME_FEED_PAGE_SIZE);
  const [showConflicts, setShowConflicts] = useState(false);
  const [showFull, setShowFull] = useState(false);
  const [showJoined, setShowJoined] = useState(false);
  const [showPast, setShowPast] = useState(false);
  const searchRef = useRef<HTMLDivElement>(null);
  const loadMoreRef = useRef<HTMLDivElement>(null);
  const groups = useStore((s) => s.groups);
  const catalogEvents = useStore((s) => s.events);
  const addRecentSearch = useStore((s) => s.addRecentSearch);

  useHomeExternalEvents();
  const scrollToFilters = useHomeScrollToFilters();
  const { storyEvents: catalogStories, seekingHostEvents, isSeekingHost } = useStoryEvents();

  const feed = useHomeEventFeed({
    feedType,
    seekingHostOnly,
    isSeekingHost,
  });

  const { searchQuery, handleSearchChange, initialSearch, sortedEvents, clearAllFilters, isLoading, schedule } = feed;
  const pinnedEvents = useMemo(
    () => resolvePinnedHeroEvents(catalogEvents, pinnedEventIds),
    [catalogEvents, pinnedEventIds],
  );
  const heroEvent = pinnedEvents[0] ?? null;
  const peekEvent = useMemo(
    () => resolveHomeHeroEvent(catalogEvents, peekEventId) ?? heroEvent,
    [catalogEvents, peekEventId, heroEvent],
  );

  useEffect(() => {
    if (pinnedEventIds.length === pinnedEvents.length) return;
    setPinnedEventIds(pinnedEvents.map((event) => event.id));
    if (pinnedEvents.length === 0) {
      setAddCompareMode(false);
      setPeekEventId(null);
      setConditionsOpen(false);
    }
  }, [pinnedEventIds.length, pinnedEvents]);

  useEffect(() => {
    if (!peekEventId) return;
    if (peekEvent && peekEvent.id === peekEventId) return;
    setPeekEventId(heroEvent?.id ?? null);
    if (!heroEvent) setConditionsOpen(false);
  }, [peekEventId, peekEvent, heroEvent]);

  const hidePast = Boolean(searchQuery.trim());
  const buckets = useMemo(
    () =>
      partitionQuietCatalog(sortedEvents, {
        userId: feed.currentUser?.id,
        groups,
        catalog: catalogEvents,
        hidePast,
      }),
    [sortedEvents, feed.currentUser?.id, groups, catalogEvents, hidePast],
  );

  const shownEvents = useMemo(() => {
    const list = [...buckets.primary];
    if (showConflicts) list.push(...buckets.conflicts);
    if (showFull) list.push(...buckets.full);
    if (showJoined) list.push(...buckets.joined);
    if (showPast) list.push(...buckets.past);
    return list;
  }, [buckets, showConflicts, showFull, showJoined, showPast]);

  const storyEvents = useMemo(() => {
    let scheduled = isScheduleFilterActive(schedule)
      ? catalogStories.filter((event) => eventMatchesSchedule(event, schedule))
      : catalogStories;
    if (searchQuery.trim()) {
      scheduled = scheduled.filter((event) => matchesHomeSearchQuery(event, searchQuery, language));
    }
    if (hidePast) scheduled = scheduled.filter((event) => !isEventPast(event));
    return storiesWithoutFeedDupes(
      scheduled,
      new Set(shownEvents.slice(0, visibleEventsCount).map((event) => event.id)),
    );
  }, [catalogStories, schedule, shownEvents, visibleEventsCount, searchQuery, hidePast, language]);

  useEffect(() => {
    if (initialSearch && searchQuery === initialSearch) {
      setFeedType('Discover');
    }
  }, [initialSearch, searchQuery]);

  useEffect(() => {
    const handler = (e: MouseEvent) => {
      const node = e.target as Node | null;
      if (searchRef.current?.contains(node)) return;
      if (node instanceof Element && node.closest('[data-home-search-menu]')) return;
      setShowSearchSuggestions(false);
    };
    document.addEventListener('mousedown', handler);
    return () => document.removeEventListener('mousedown', handler);
  }, []);

  const visibleEvents = shownEvents.slice(0, visibleEventsCount);
  const hasMoreEvents = visibleEventsCount < shownEvents.length;

  const loadMoreEvents = useCallback(() => {
    setVisibleEventsCount((count) => Math.min(count + HOME_FEED_PAGE_SIZE, shownEvents.length));
  }, [shownEvents.length]);

  useEffect(() => {
    const node = loadMoreRef.current;
    if (!node || isLoading || !hasMoreEvents) return;
    const root = document.getElementById('main-content');
    const observer = new IntersectionObserver(
      (entries) => {
        if (entries[0]?.isIntersecting) loadMoreEvents();
      },
      { root, rootMargin: '0px 0px 280px 0px', threshold: 0 },
    );
    observer.observe(node);
    return () => observer.disconnect();
  }, [isLoading, hasMoreEvents, loadMoreEvents, visibleEventsCount]);

  const searchSuggestions = getDefaultHomeSearchSuggestions(t);
  const eventMatches = useMemo(() => {
    const matches = suggestHomeEvents(catalogEvents, searchQuery, language, { includePast: showPast });
    if (!addCompareMode) return matches;
    const pinned = new Set(pinnedEventIds);
    return matches.filter((event) => !pinned.has(event.id));
  }, [catalogEvents, searchQuery, language, showPast, addCompareMode, pinnedEventIds]);
  const pickHeroEvent = useCallback(
    (event: Event) => {
      setPinnedEventIds((ids) => pinHeroEventId(ids, event.id, addCompareMode ? 'add' : 'select'));
      setShowSearchSuggestions(false);
      handleSearchChange('');
      addRecentSearch(event.title);
      if (addCompareMode) {
        setAddCompareMode(false);
        setConditionsOpen(false);
        return;
      }
      setPeekEventId(event.id);
      setConditionsOpen(true);
    },
    [addRecentSearch, addCompareMode, handleSearchChange],
  );
  const beginAddCompare = useCallback(() => {
    setAddCompareMode((open) => {
      const next = !open;
      if (next) {
        setShowSearchSuggestions(true);
        queueMicrotask(() => {
          searchRef.current?.querySelector('input')?.focus();
        });
      }
      return next;
    });
  }, []);
  const unpinHeroEvent = useCallback((event: Event) => {
    setPinnedEventIds((ids) => {
      const next = unpinHeroEventId(ids, event.id);
      if (next.length < MAX_PINNED_HERO_EVENTS) setAddCompareMode(false);
      return next;
    });
    setPeekEventId((current) => (current === event.id ? null : current));
    setConditionsOpen((open) => (peekEventId === event.id ? false : open));
  }, [peekEventId]);
  const openComparedEvent = useCallback((event: Event) => {
    setPeekEventId(event.id);
    setConditionsOpen(true);
    setShowSearchSuggestions(false);
  }, []);
  const handleHeroSearchInput = useCallback(
    (value: string) => {
      handleSearchChange(value);
      setShowSearchSuggestions(true);
    },
    [handleSearchChange],
  );
  const pickSearchSuggestion = useCallback(
    (value: string) => {
      handleSearchChange(value);
      setShowSearchSuggestions(false);
    },
    [handleSearchChange],
  );

  const handleClearAll = () => {
    clearAllFilters();
    setSeekingHostOnly(false);
    setShowConflicts(false);
    setShowFull(false);
    setShowJoined(false);
    setShowPast(false);
  };

  const quietReveal: QuietRevealFilterState = {
    conflictCount: buckets.conflicts.length,
    showConflicts,
    onToggleConflicts: () => setShowConflicts((v) => !v),
    fullCount: buckets.full.length,
    showFull,
    onToggleFull: () => setShowFull((v) => !v),
    joinedCount: buckets.joined.length,
    showJoined,
    onToggleJoined: () => setShowJoined((v) => !v),
    pastCount: buckets.past.length,
    showPast,
    onTogglePast: () => setShowPast((v) => !v),
  };
  const quietRevealOnCount = quietRevealActiveCount(quietReveal);
  const filterBadgeCount = feed.activeFilterCount + quietRevealOnCount;

  useEffect(() => {
    if (isDesktopFilters) setFilterSheetOpen(false);
    else setFiltersExpanded(false);
  }, [isDesktopFilters]);

  const filtersOpen = isDesktopFilters ? filtersExpanded : filterSheetOpen;
  const toggleFilters = () => {
    if (isDesktopFilters) setFiltersExpanded((open) => !open);
    else setFilterSheetOpen((open) => !open);
  };

  return {
    t,
    feedType,
    setFeedType,
    showSearchSuggestions,
    setShowSearchSuggestions,
    filterSheetOpen,
    setFilterSheetOpen,
    filtersExpanded,
    filtersOpen,
    toggleFilters,
    seekingHostOnly,
    setSeekingHostOnly,
    visibleEvents,
    shownEvents,
    hasMoreEvents,
    loadMoreEvents,
    searchRef,
    loadMoreRef,
    scrollToFilters,
    storyEvents,
    quietReveal,
    quietRevealOnCount,
    filterBadgeCount,
    seekingHostEvents,
    isSeekingHost,
    feed,
    searchSuggestions,
    handleClearAll,
    searchQuery,
    handleSearchChange,
    handleHeroSearchInput,
    pickSearchSuggestion,
    eventMatches,
    heroEvent,
    pinnedEvents,
    addCompareMode,
    pickHeroEvent,
    beginAddCompare,
    unpinHeroEvent,
    openComparedEvent,
    heroCompare: {
      pinned: pinnedEvents,
      addMode: addCompareMode,
      onBeginAdd: beginAddCompare,
      onRemove: unpinHeroEvent,
      onOpen: openComparedEvent,
    },
    peekEvent,
    conditionsOpen: conditionsOpen && Boolean(peekEvent),
    closeConditions: () => setConditionsOpen(false),
  };
}
