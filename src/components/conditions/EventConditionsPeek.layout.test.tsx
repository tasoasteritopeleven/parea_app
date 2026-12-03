import { afterEach, describe, expect, it, vi } from 'vitest';
import type { ReactNode } from 'react';
import { createRoot } from 'react-dom/client';
import { flushSync } from 'react-dom';
import { MemoryRouter } from 'react-router-dom';
import { LanguageProvider } from '../../lib/LanguageProvider';
import { authoredEvents } from '../../data/mockEvents';
import { EventConditionsPeek } from './EventConditionsChip';

vi.mock('./EventConditionsPanel', () => ({
  EventConditionsPanel: () => <p data-summary-copy="">Κρύο 2°</p>,
}));
vi.mock('./EventConditionsExtendedPanel', () => ({
  EventConditionsExtendedPanel: () => <p>extended</p>,
}));

const yoga = authoredEvents.find((e) => e.id === 'e6')!;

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
    unmount: () => {
      flushSync(() => root.unmount());
      container.remove();
    },
  };
}

describe('«Πριν πας» photo sheet', () => {
  afterEach(() => {
    document.body.replaceChildren();
  });

  it('fills the modal edge-to-edge and exposes a sampled cover tone', () => {
    const { unmount } = mount(<EventConditionsPeek event={yoga} open onClose={() => {}} />);
    const modal = document.querySelector('[data-modal-panel]') as HTMLElement | null;
    expect(modal).toBeTruthy();
    expect(modal?.className.split(/\s+/)).toContain('p-0');
    expect(modal?.getAttribute('data-cover-tone')).toMatch(/^(light|dark)$/);

    const deck = document.querySelector('[data-conditions-deck]') as HTMLElement | null;
    expect(deck?.getAttribute('data-image-depth')).toBe('full');
    expect(deck?.getAttribute('data-cover-tone')).toMatch(/^(light|dark)$/);
    expect(deck?.className).toMatch(/rounded-none/);
    expect(deck?.className).toMatch(/border-0/);
    const content = deck?.querySelector('.z-10');
    expect(content?.className).toMatch(/pt-14/);
    expect(content?.className.split(/\s+/)).not.toContain('p-3.5');

    const backdrop = document.querySelector('[data-conditions-backdrop]');
    expect(backdrop?.getAttribute('data-conditions-backdrop')).toBe('full');
    expect(backdrop?.className).toMatch(/\binset-0\b/);
    unmount();
  });
});
