import { afterEach, describe, expect, it, vi } from 'vitest';
import type { ReactNode } from 'react';
import { createRoot } from 'react-dom/client';
import { flushSync } from 'react-dom';
import { MemoryRouter } from 'react-router-dom';
import { LanguageProvider } from '../../lib/LanguageProvider';
import { authoredEvents } from '../../data/mockEvents';
import { EventConditionsChip } from './EventConditionsChip';
import { EventConditionsSection } from './EventConditionsSection';

vi.mock('./EventConditionsDeck', () => ({
  EventConditionsDeck: ({ event }: { event: { id: string } }) => (
    <div data-conditions-deck="" data-event-id={event.id} />
  ),
}));

const outdoor = authoredEvents.find((e) => e.id === 'e1')!;

function mount(node: ReactNode) {
  const container = document.createElement('div');
  document.body.appendChild(container);
  const root = createRoot(container);
  flushSync(() =>
    root.render(
      <LanguageProvider>
        <MemoryRouter>{node}</MemoryRouter>
      </LanguageProvider>,
    ),
  );
  return {
    container,
    unmount: () => {
      flushSync(() => root.unmount());
      container.remove();
    },
  };
}

describe('«Πριν πας» mounts the extended conditions deck', () => {
  afterEach(() => {
    document.body.replaceChildren();
  });

  it('puts the swipe deck on the event page section', () => {
    const { unmount } = mount(<EventConditionsSection event={outdoor} />);
    const deck = document.querySelector('[data-conditions-deck]');
    expect(deck).toBeTruthy();
    expect(deck?.getAttribute('data-event-id')).toBe('e1');
    unmount();
  });

  it('opens the swipe deck from the weather chip', () => {
    const { unmount } = mount(<EventConditionsChip event={outdoor} />);
    expect(document.querySelector('[data-conditions-deck]')).toBeNull();
    const chip = document.querySelector('[data-conditions-chip]') as HTMLButtonElement;
    flushSync(() => chip.click());
    const deck = document.querySelector('[data-conditions-deck]');
    expect(deck).toBeTruthy();
    expect(deck?.getAttribute('data-event-id')).toBe('e1');
    unmount();
  });
});
