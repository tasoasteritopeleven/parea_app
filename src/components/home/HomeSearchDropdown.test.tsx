import { afterEach, describe, expect, it, vi } from 'vitest';
import { createRoot } from 'react-dom/client';
import { flushSync } from 'react-dom';
import { HomeSearchDropdown } from './HomeSearchDropdown';
import type { Event } from '../../types';

function event(partial: Partial<Event> & Pick<Event, 'id' | 'title'>): Event {
  return {
    category: 'music',
    description: '',
    date: '2026-12-10',
    time: '21:00',
    duration: '2h',
    locationArea: 'Gazi, Athens',
    isPaid: false,
    price: 0,
    organizerId: 'o1',
    safetyLevel: 'low',
    minTrustTierAccess: '1_explorer',
    maxParticipants: 8,
    ...partial,
  };
}

function mount(node: React.ReactNode) {
  const container = document.createElement('div');
  document.body.appendChild(container);
  const root = createRoot(container);
  flushSync(() => root.render(<div data-search-anchor="">{node}</div>));
  return {
    unmount: () => {
      flushSync(() => root.unmount());
      container.remove();
    },
  };
}

describe('HomeSearchDropdown event autocomplete', () => {
  afterEach(() => {
    document.body.replaceChildren();
  });

  it('lists matching events while typing and picking opens that event', () => {
    const onPickEvent = vi.fn();
    const gig = event({ id: 'q1', title: 'Release Athens 2026' });
    const { unmount } = mount(
      <HomeSearchDropdown
        popularSuggestions={['Hiking']}
        onPick={vi.fn()}
        show
        searchQuery="release"
        eventMatches={[gig]}
        onPickEvent={onPickEvent}
      />,
    );
    const option = document.querySelector('[data-home-search-event="q1"]') as HTMLButtonElement | null;
    expect(option).toBeTruthy();
    expect(option?.textContent).toMatch(/Release Athens/);
    expect(document.body.textContent).not.toMatch(/Hiking/);
    option?.click();
    expect(onPickEvent).toHaveBeenCalledWith(gig);
    unmount();
  });
});
