import { afterEach, describe, expect, it, vi } from 'vitest';
import { createRoot } from 'react-dom/client';
import { flushSync } from 'react-dom';
import { MemoryRouter } from 'react-router-dom';
import { createRef } from 'react';
import { LanguageProvider } from '../../lib/LanguageProvider';
import { HeroSearchForm, HERO_SEARCH_FIELD_CLASS } from './HeroSearchForm';

function mount() {
  const container = document.createElement('div');
  document.body.appendChild(container);
  const root = createRoot(container);
  const onChange = vi.fn();
  const onFocus = vi.fn();
  flushSync(() =>
    root.render(
      <LanguageProvider>
        <MemoryRouter>
          <HeroSearchForm
            searchRef={createRef<HTMLDivElement>()}
            value="SNFCC"
            onChange={onChange}
            onFocus={onFocus}
            placeholder="Αναζήτηση εμπειριών..."
            showMapPin
          />
        </MemoryRouter>
      </LanguageProvider>,
    ),
  );
  return {
    container,
    onChange,
    onFocus,
    unmount: () => {
      flushSync(() => root.unmount());
      container.remove();
    },
  };
}

describe('HeroSearchForm', () => {
  afterEach(() => {
    document.body.replaceChildren();
  });

  it('uses a white-fill form, not glass hero tokens', () => {
    const { unmount } = mount();
    const form = document.querySelector('[data-hero-search-form]');
    expect(form?.tagName).toBe('FORM');
    expect(form?.getAttribute('role')).toBe('search');
    const input = form?.querySelector('input.hero-search-field') as HTMLInputElement | null;
    expect(input).toBeTruthy();
    expect(input?.className).toContain('bg-white');
    expect(input?.className).toContain('text-ink');
    expect(HERO_SEARCH_FIELD_CLASS).toContain('bg-white');
    expect(input?.className).not.toMatch(/bg-white\/1/);
    expect(input?.className.split(/\s+/)).not.toContain('text-white');
    unmount();
  });

  it('keeps typing and focus for in-widget autocomplete', () => {
    const { onChange, onFocus, unmount } = mount();
    const input = document.querySelector('[data-hero-search-form] input') as HTMLInputElement;
    input.focus();
    expect(onFocus).toHaveBeenCalled();
    const setValue = Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype, 'value')?.set;
    setValue?.call(input, 'yoga');
    input.dispatchEvent(new Event('input', { bubbles: true }));
    expect(onChange).toHaveBeenCalledWith('yoga');
    unmount();
  });
});
