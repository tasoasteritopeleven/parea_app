import { afterEach, describe, expect, it } from 'vitest';
import type { ReactNode } from 'react';
import { createRoot } from 'react-dom/client';
import { flushSync } from 'react-dom';
import { LanguageProvider } from '../../lib/LanguageProvider';
import { SmartLinkDiscoveryBanner } from './SmartLinkDiscoveryBanner';

function mount(node: ReactNode) {
  const container = document.createElement('div');
  document.body.appendChild(container);
  const root = createRoot(container);
  flushSync(() => root.render(<LanguageProvider>{node}</LanguageProvider>));
  return {
    unmount: () => {
      flushSync(() => root.unmount());
      container.remove();
    },
  };
}

describe('SmartLinkDiscoveryBanner', () => {
  afterEach(() => {
    document.body.replaceChildren();
    try {
      localStorage.removeItem('nakamas.smartLinkDiscoveryBannerDismissed.v1');
    } catch {
      /* ignore */
    }
  });

  it('uses ink-colored bilingual title so vibrant-dark meets WCAG contrast', () => {
    const { unmount } = mount(<SmartLinkDiscoveryBanner />);
    const banner = document.querySelector('[data-smart-link-banner]') as HTMLElement;
    expect(banner).toBeTruthy();
    const title = banner.querySelector('.font-bold') as HTMLElement;
    expect(title.className.split(/\s+/)).toContain('text-ink');
    expect(title.className.split(/\s+/)).not.toContain('text-accent');
    expect(title.textContent).toMatch(/Έξυπνοι σύνδεσμοι Parea|Parea Smart Links/);
    unmount();
  });
});
