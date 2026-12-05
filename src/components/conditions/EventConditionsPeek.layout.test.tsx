import { afterEach, describe, expect, it, vi } from 'vitest';
import type { ReactNode } from 'react';
import { createRoot } from 'react-dom/client';
import { flushSync } from 'react-dom';
import { MemoryRouter } from 'react-router-dom';
import { LanguageProvider } from '../../lib/LanguageProvider';
import { authoredEvents } from '../../data/mockEvents';
import { useStore } from '../../store';
import { EventConditionsPeek } from './EventConditionsChip';

vi.mock('./EventConditionsPanel', () => ({
  EventConditionsPanel: () => <p data-summary-copy="">Κρύο 2°</p>,
}));
vi.mock('./EventConditionsExtendedPanel', () => ({
  EventConditionsExtendedPanel: () => (
    <div data-extended-copy="" style={{ minHeight: '160vh' }}>
      <p>extended forecast</p>
    </div>
  ),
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
    vi.unstubAllGlobals();
    useStore.getState().setConditionsCoverTheme('sampled');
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
    expect(backdrop?.getAttribute('data-cover-presentation')).toBe('sampled');
    expect(backdrop?.className).toMatch(/\binset-0\b/);
    expect(modal?.querySelector('h2')?.className).toMatch(/text-white|text-ink/);
    unmount();
  });

  it('lets a phone-sized Extended sheet scroll to the Open event footer', () => {
    vi.stubGlobal('innerWidth', 390);
    vi.stubGlobal('innerHeight', 667);
    const { unmount } = mount(<EventConditionsPeek event={yoga} open onClose={() => {}} />);
    const panel = document.querySelector('[data-modal-panel]') as HTMLElement;
    const classes = panel.className.split(/\s+/);
    expect(classes).toContain('p-0');
    expect(classes).toContain('overflow-y-auto');
    expect(classes).toContain('overscroll-contain');
    expect(classes).toContain('min-h-0');
    expect(classes).not.toContain('overflow-hidden');
    expect(classes).toContain('max-h-[90vh]');

    const swipeViewport = panel.querySelector('[data-conditions-swipe-viewport]') as HTMLElement;
    expect(swipeViewport).toBeTruthy();
    expect(swipeViewport.className.split(/\s+/)).not.toContain('touch-pan-y');
    expect(swipeViewport.className.split(/\s+/)).toContain('overflow-hidden');

    const extendedTab = Array.from(panel.querySelectorAll('[role="tab"]')).find(
      (tab) => tab.getAttribute('aria-selected') === 'false',
    ) as HTMLButtonElement;
    flushSync(() => extendedTab.click());
    expect(panel.querySelector('[data-extended-copy]')).toBeTruthy();

    const footer = panel.querySelector('[data-conditions-open-event]') as HTMLButtonElement;
    expect(footer).toBeTruthy();
    Object.defineProperty(panel, 'clientHeight', { configurable: true, value: 600 });
    Object.defineProperty(panel, 'scrollHeight', { configurable: true, value: 1800 });
    footer.scrollIntoView = () => {
      panel.scrollTop = panel.scrollHeight - panel.clientHeight;
    };
    footer.scrollIntoView();
    expect(panel.scrollTop).toBe(1200);
    expect(panel.contains(footer)).toBe(true);
    expect(footer.textContent).toMatch(/Άνοιγμα εκδήλωσης|Open event/);
    unmount();
    vi.unstubAllGlobals();
  });

  it('photo-band Peek uses the Animus backdrop header and still allows vertical scroll', () => {
    useStore.getState().setConditionsCoverTheme('photo-band');
    const { unmount } = mount(<EventConditionsPeek event={yoga} open onClose={() => {}} />);
    const modal = document.querySelector('[data-modal-panel]') as HTMLElement;
    expect(modal.className.split(/\s+/)).toContain('p-0');
    expect(modal.className.split(/\s+/)).toContain('overflow-y-auto');
    expect(modal.querySelector('h2')?.className).toMatch(/text-white/);

    const backdrop = document.querySelector('[data-conditions-backdrop]') as HTMLElement;
    expect(backdrop.getAttribute('data-cover-presentation')).toBe('photo-band');
    expect(backdrop.className).toContain('inset-x-0');

    const deck = document.querySelector('[data-conditions-deck]') as HTMLElement;
    expect(deck.getAttribute('data-cover-presentation')).toBe('photo-band');
    const swipeViewport = modal.querySelector('[data-conditions-swipe-viewport]') as HTMLElement;
    expect(swipeViewport.className.split(/\s+/)).not.toContain('touch-pan-y');
    unmount();
  });
});
