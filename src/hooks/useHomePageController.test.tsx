import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import type { ReactNode } from 'react';
import { createRoot } from 'react-dom/client';
import { flushSync } from 'react-dom';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { MemoryRouter } from 'react-router-dom';
import { LanguageProvider } from '../lib/LanguageProvider';
import { queryKeys } from '../lib/queryClient';
import { useStore } from '../store';
import type { Event } from '../types';
import { useHomePageController } from './useHomePageController';

function Probe() {
  const ctrl = useHomePageController();
  const catalog = useStore((s) => s.events);
  return (
    <div>
      <span
        data-hero-date={ctrl.heroEvent?.date ?? ''}
        data-hero-time={ctrl.heroEvent?.time ?? ''}
        data-open={ctrl.conditionsOpen ? '1' : '0'}
        data-menu={ctrl.showSearchSuggestions ? '1' : '0'}
        data-query={ctrl.searchQuery}
        data-past-count={String(ctrl.quietReveal.pastCount)}
        data-show-past={ctrl.quietReveal.showPast ? '1' : '0'}
        data-match-ids={ctrl.eventMatches.map((event) => event.id).join(',')}
        data-shown-ids={ctrl.shownEvents.map((event) => event.id).join(',')}
      />
      <input
        data-hero-search
        value={ctrl.searchQuery}
        onChange={(e) => ctrl.handleHeroSearchInput(e.target.value)}
        onFocus={() => ctrl.setShowSearchSuggestions(true)}
      />
      <button type="button" data-pick-popular onClick={() => ctrl.pickSearchSuggestion('Concerts')}>
        Concerts
      </button>
      <button type="button" data-type-edit onClick={() => ctrl.handleHeroSearchInput('Concert')}>
        edit
      </button>
      <button type="button" data-type-tavros onClick={() => ctrl.handleHeroSearchInput('Ταύρος')}>
        tavros
      </button>
      <button type="button" data-toggle-past onClick={ctrl.quietReveal.onTogglePast}>
        past
      </button>
      <button
        type="button"
        data-pick-event
        onClick={() => {
          const event = catalog.find((row) => row.id === 'e_hero_live');
          if (event) ctrl.pickHeroEvent(event);
        }}
      >
        pick
      </button>
    </div>
  );
}

function mount(node: ReactNode) {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false, enabled: false } } });
  client.setQueryData(queryKeys.events, useStore.getState().events);
  const container = document.createElement('div');
  document.body.appendChild(container);
  const root = createRoot(container);
  flushSync(() =>
    root.render(
      <QueryClientProvider client={client}>
        <LanguageProvider>
          <MemoryRouter>{node}</MemoryRouter>
        </LanguageProvider>
      </QueryClientProvider>,
    ),
  );
  return {
    unmount: () => {
      flushSync(() => root.unmount());
      container.remove();
      client.clear();
    },
  };
}

function seedHeroEvent(): Event {
  const s = useStore.getState();
  const event: Event = {
    ...s.events[0],
    id: 'e_hero_live',
    title: 'Friday gig',
    date: '2026-12-04',
    time: '21:00',
    status: 'active',
  };
  useStore.setState({ events: [...s.events.filter((row) => row.id !== event.id), event] });
  return event;
}

function seedPastTavrosEvent(): Event {
  const s = useStore.getState();
  const event: Event = {
    ...s.events[0],
    id: 'e_tavros_past',
    title: 'Warehouse vinyl night',
    description: 'Late set in an old plant.',
    tags: ['vinyl'],
    locationArea: 'Tavros, Athens',
    date: '2025-11-01',
    time: '21:00',
    status: 'active',
  };
  useStore.setState({ events: [...s.events.filter((row) => row.id !== event.id), event] });
  return event;
}

describe('useHomePageController greeting widget', () => {
  beforeEach(() => {
    useStore.getState().enterDemoMode();
    useStore.getState().exitDemoMode();
    useStore.getState().enterDemoMode();
  });

  afterEach(() => {
    document.body.replaceChildren();
  });

  it('derives heroEvent from the catalog so Move uses the new date', () => {
    seedHeroEvent();
    const { unmount } = mount(<Probe />);
    flushSync(() => (document.querySelector('[data-pick-event]') as HTMLButtonElement).click());
    expect(document.querySelector('[data-hero-date]')?.getAttribute('data-hero-date')).toBe('2026-12-04');
    expect(document.querySelector('[data-open]')?.getAttribute('data-open')).toBe('1');

    flushSync(() => useStore.getState().rescheduleEvent('e_hero_live', '2026-12-06', '19:00'));
    expect(document.querySelector('[data-hero-date]')?.getAttribute('data-hero-date')).toBe('2026-12-06');
    expect(document.querySelector('[data-hero-time]')?.getAttribute('data-hero-time')).toBe('19:00');
    expect(document.querySelector('[data-open]')?.getAttribute('data-open')).toBe('1');

    flushSync(() =>
      useStore.setState({
        events: useStore.getState().events.filter((row) => row.id !== 'e_hero_live'),
      }),
    );
    expect(document.querySelector('[data-hero-date]')?.getAttribute('data-hero-date')).toBe('');
    expect(document.querySelector('[data-open]')?.getAttribute('data-open')).toBe('0');
    unmount();
  });

  it('reopens autocomplete after a popular pick when the user keeps typing', () => {
    const { unmount } = mount(<Probe />);
    flushSync(() => (document.querySelector('[data-hero-search]') as HTMLInputElement).focus());
    flushSync(() => (document.querySelector('[data-pick-popular]') as HTMLButtonElement).click());
    expect(document.querySelector('[data-menu]')?.getAttribute('data-menu')).toBe('0');
    expect(document.querySelector('[data-query]')?.getAttribute('data-query')).toBe('Concerts');

    flushSync(() => (document.querySelector('[data-type-edit]') as HTMLButtonElement).click());
    expect(document.querySelector('[data-menu]')?.getAttribute('data-menu')).toBe('1');
    expect(document.querySelector('[data-query]')?.getAttribute('data-query')).toBe('Concert');
    unmount();
  });

  it('reveals a past location-only hit when Past ones turns on, without changing the query', () => {
    seedPastTavrosEvent();
    const { unmount } = mount(<Probe />);
    flushSync(() => (document.querySelector('[data-type-tavros]') as HTMLButtonElement).click());

    const hero = () => document.querySelector('[data-query]');
    expect(hero()?.getAttribute('data-query')).toBe('Ταύρος');
    expect(Number(hero()?.getAttribute('data-past-count'))).toBeGreaterThan(0);
    expect(hero()?.getAttribute('data-match-ids')?.split(',') ?? []).not.toContain('e_tavros_past');
    expect(hero()?.getAttribute('data-shown-ids')?.split(',') ?? []).not.toContain('e_tavros_past');

    flushSync(() => (document.querySelector('[data-toggle-past]') as HTMLButtonElement).click());
    expect(hero()?.getAttribute('data-query')).toBe('Ταύρος');
    expect(hero()?.getAttribute('data-show-past')).toBe('1');
    expect(hero()?.getAttribute('data-match-ids')?.split(',') ?? []).toContain('e_tavros_past');
    expect(hero()?.getAttribute('data-shown-ids')?.split(',') ?? []).toContain('e_tavros_past');
    unmount();
  });
});
