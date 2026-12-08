import { afterEach, describe, expect, it } from 'vitest';
import type { ReactNode } from 'react';
import { createRoot } from 'react-dom/client';
import { flushSync } from 'react-dom';
import { LanguageProvider } from '../../lib/LanguageProvider';
import { useStore } from '../../store';
import { ConditionsCoverThemeSetting } from './ConditionsCoverThemeSetting';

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

describe('Settings widget cover themes', () => {
  afterEach(() => {
    document.body.replaceChildren();
    useStore.getState().setConditionsCoverTheme('sampled');
  });

  it('lists both bilingual themes and persists the photo-band choice immediately', () => {
    const { unmount } = mount(<ConditionsCoverThemeSetting />);
    const sampled = document.querySelector('[data-cover-theme-option="sampled"]') as HTMLButtonElement;
    const photoBand = document.querySelector('[data-cover-theme-option="photo-band"]') as HTMLButtonElement;
    expect(sampled.textContent).toMatch(/Πλήρες κάδρο · αντίθεση φωτογραφίας|Full-bleed · sampled contrast/);
    expect(photoBand.textContent).toMatch(/Ζώνη φωτογραφίας · σκούρο πέπλο|Photo band · dark veil/);
    expect(useStore.getState().conditionsCoverTheme).toBe('sampled');
    expect(sampled.textContent).toMatch(/Ενεργό|Active/);

    flushSync(() => photoBand.click());
    expect(useStore.getState().conditionsCoverTheme).toBe('photo-band');
    expect(photoBand.textContent).toMatch(/Ενεργό|Active/);
    expect(sampled.textContent).not.toMatch(/Ενεργό|Active/);
    unmount();
  });
});
