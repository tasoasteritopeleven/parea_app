import { afterEach, describe, expect, it } from 'vitest';
import { createRoot } from 'react-dom/client';
import { flushSync } from 'react-dom';
import type { Event } from '../../types';
import { mockEvents } from '../../data/mockEvents';
import { ConditionsPhotoBackdrop } from './ConditionsPhotoBackdrop';

function coverEvent(): Event {
  return {
    ...mockEvents[0],
    id: 'cover',
    title: 'Cover gig',
    imageUrl: 'https://example.test/cover.jpg',
  };
}

function mount(node: React.ReactNode) {
  const container = document.createElement('div');
  document.body.appendChild(container);
  const root = createRoot(container);
  flushSync(() => root.render(node));
  return {
    container,
    unmount: () => {
      flushSync(() => root.unmount());
      container.remove();
    },
  };
}

describe('ConditionsPhotoBackdrop presentations', () => {
  afterEach(() => {
    document.body.replaceChildren();
  });

  it('sampled full-bleed covers the widget with the sampled tone', () => {
    const { container, unmount } = mount(
      <div className="relative h-40">
        <ConditionsPhotoBackdrop event={coverEvent()} depth="full" tone="light" presentation="sampled" />
      </div>,
    );
    const backdrop = container.querySelector('[data-conditions-backdrop="full"]') as HTMLElement;
    expect(backdrop.getAttribute('data-cover-presentation')).toBe('sampled');
    expect(backdrop.getAttribute('data-cover-tone')).toBe('light');
    expect(backdrop.className).toContain('inset-0');
    expect(backdrop.className).not.toContain('inset-x-0');
    unmount();
  });

  it('photo-band keeps a top crop and a dark veil even on a light cover', () => {
    const { container, unmount } = mount(
      <div className="relative h-40">
        <ConditionsPhotoBackdrop event={coverEvent()} depth="full" tone="light" presentation="photo-band" />
      </div>,
    );
    const backdrop = container.querySelector('[data-conditions-backdrop="full"]') as HTMLElement;
    expect(backdrop.getAttribute('data-cover-presentation')).toBe('photo-band');
    expect(backdrop.getAttribute('data-cover-tone')).toBe('dark');
    expect(backdrop.className).toContain('inset-x-0');
    expect(backdrop.className).toContain('top-0');
    expect(backdrop.className).not.toMatch(/(?:^| )inset-0(?: |$)/);
    const veil = Array.from(backdrop.querySelectorAll('div')).find((el) =>
      el.className.includes('from-black/65'),
    );
    expect(veil).toBeTruthy();
    expect(veil?.className).toMatch(/to-black\/60/);
    unmount();
  });
});
