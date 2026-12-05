import { afterEach, describe, expect, it, vi } from 'vitest';
import type { ReactNode } from 'react';
import { createRoot } from 'react-dom/client';
import { flushSync } from 'react-dom';
import { LanguageProvider } from '../../lib/LanguageProvider';
import { authoredEvents } from '../../data/mockEvents';
import { EventConditionsDeck } from './EventConditionsDeck';

vi.mock('./EventConditionsPanel', () => ({
  EventConditionsPanel: () => <button type="button">summary-control</button>,
}));
vi.mock('./EventConditionsExtendedPanel', () => ({
  EventConditionsExtendedPanel: () => <button type="button">extended-control</button>,
}));

const outdoor = authoredEvents.find((e) => e.id === 'e1')!;

function mount(node: ReactNode) {
  const container = document.createElement('div');
  document.body.appendChild(container);
  const root = createRoot(container);
  flushSync(() => root.render(<LanguageProvider>{node}</LanguageProvider>));
  return {
    container,
    unmount: () => {
      flushSync(() => root.unmount());
      container.remove();
    },
  };
}

describe('EventConditionsDeck inert panes', () => {
  afterEach(() => {
    document.body.replaceChildren();
  });

  it('marks the inactive Summary/Extended pane inert so it is not tabbable', () => {
    const { unmount } = mount(<EventConditionsDeck event={outdoor} imageDepth="photo" />);
    const panes = Array.from(document.querySelectorAll('[role="tabpanel"]')) as HTMLElement[];
    expect(panes).toHaveLength(2);
    expect(panes[0].hasAttribute('inert')).toBe(false);
    expect(panes[1].hasAttribute('inert')).toBe(true);
    expect(panes[1].getAttribute('aria-hidden')).toBe('true');

    const tabs = Array.from(document.querySelectorAll('[role="tab"]')) as HTMLButtonElement[];
    const extendedTab = tabs.find((tab) => tab.getAttribute('aria-selected') === 'false');
    flushSync(() => extendedTab?.click());
    const after = Array.from(document.querySelectorAll('[role="tabpanel"]')) as HTMLElement[];
    expect(after[0].hasAttribute('inert')).toBe(true);
    expect(after[1].hasAttribute('inert')).toBe(false);
    unmount();
  });

  it('does not pin vertical pans to the overflow-hidden swipe viewport', () => {
    const { unmount } = mount(<EventConditionsDeck event={outdoor} imageDepth="full" />);
    const viewport = document.querySelector('[data-conditions-swipe-viewport]') as HTMLElement;
    expect(viewport).toBeTruthy();
    const classes = viewport.className.split(/\s+/);
    expect(classes).toContain('overflow-hidden');
    expect(classes).not.toContain('touch-pan-y');
    unmount();
  });
});
