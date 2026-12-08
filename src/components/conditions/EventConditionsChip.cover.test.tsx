import { afterEach, describe, expect, it } from 'vitest';
import type { ReactNode } from 'react';
import { createRoot } from 'react-dom/client';
import { flushSync } from 'react-dom';
import { MemoryRouter } from 'react-router-dom';
import { LanguageProvider } from '../../lib/LanguageProvider';
import { authoredEvents } from '../../data/mockEvents';
import { useStore } from '../../store';
import { EventConditionsChip } from './EventConditionsChip';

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
    unmount: () => {
      flushSync(() => root.unmount());
      container.remove();
    },
  };
}

function openChip() {
  const chip = document.querySelector('[data-conditions-chip]') as HTMLButtonElement;
  flushSync(() => chip.click());
}

describe('event-card widget cover themes', () => {
  afterEach(() => {
    document.body.replaceChildren();
    useStore.getState().setConditionsCoverTheme('sampled');
  });

  it('sampled opens full-bleed contrast plus Animus compare', () => {
    const { unmount } = mount(<EventConditionsChip event={outdoor} />);
    openChip();
    const modal = document.querySelector('[data-modal-panel]') as HTMLElement;
    expect(modal.className.split(/\s+/)).toContain('p-0');
    expect(modal.getAttribute('data-cover-tone')).toMatch(/^(light|dark)$/);
    expect(document.querySelector('[data-chip-compare-trigger]')).toBeTruthy();
    const deck = document.querySelector('[data-conditions-deck]') as HTMLElement;
    expect(deck.getAttribute('data-cover-presentation')).toBe('sampled');
    expect(deck.getAttribute('data-image-depth')).toBe('full');
    const backdrop = document.querySelector('[data-conditions-backdrop]') as HTMLElement;
    expect(backdrop.getAttribute('data-cover-presentation')).toBe('sampled');
    expect(backdrop.className).toMatch(/\binset-0\b/);
    unmount();
  });

  it('photo-band restores the Animus top crop, dark veil, and compare', () => {
    useStore.getState().setConditionsCoverTheme('photo-band');
    const { unmount } = mount(<EventConditionsChip event={outdoor} />);
    openChip();
    const modal = document.querySelector('[data-modal-panel]') as HTMLElement;
    expect(modal.querySelector('h2')?.className).toMatch(/text-white/);
    expect(document.querySelector('[data-chip-compare-trigger]')).toBeTruthy();
    const backdrop = document.querySelector('[data-conditions-backdrop]') as HTMLElement;
    expect(backdrop.getAttribute('data-cover-presentation')).toBe('photo-band');
    expect(backdrop.className).toContain('inset-x-0');
    const veil = Array.from(backdrop.querySelectorAll('div')).find((el) =>
      el.className.includes('from-black/65'),
    );
    expect(veil).toBeTruthy();
    const deck = document.querySelector('[data-conditions-deck]') as HTMLElement;
    expect(deck.getAttribute('data-cover-presentation')).toBe('photo-band');
    unmount();
  });

  it('switching the persisted Settings theme updates the open widget', () => {
    const { unmount } = mount(<EventConditionsChip event={outdoor} />);
    openChip();
    expect(document.querySelector('[data-conditions-deck]')?.getAttribute('data-cover-presentation')).toBe(
      'sampled',
    );
    flushSync(() => useStore.getState().setConditionsCoverTheme('photo-band'));
    expect(document.querySelector('[data-conditions-deck]')?.getAttribute('data-cover-presentation')).toBe(
      'photo-band',
    );
    expect(document.querySelector('[data-conditions-backdrop]')?.getAttribute('data-cover-presentation')).toBe(
      'photo-band',
    );
    unmount();
  });
});
