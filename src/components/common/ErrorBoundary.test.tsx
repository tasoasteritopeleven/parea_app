import { afterEach, describe, expect, it } from 'vitest';
import { createRoot } from 'react-dom/client';
import { flushSync } from 'react-dom';
import { LanguageProvider } from '../../lib/LanguageProvider';
import { ErrorBoundary } from './ErrorBoundary';

function Boom({ message }: { message: string }): never {
  throw new TypeError(message);
}

function mount(message: string) {
  const container = document.createElement('div');
  document.body.appendChild(container);
  const root = createRoot(container);
  flushSync(() =>
    root.render(
      <LanguageProvider>
        <ErrorBoundary>
          <Boom message={message} />
        </ErrorBoundary>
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

describe('ErrorBoundary import recovery', () => {
  afterEach(() => {
    document.body.replaceChildren();
  });

  it('shows Try again for Safari’s module-script failure', () => {
    const { unmount } = mount('Importing a module script failed.');
    const btn = document.querySelector('[data-import-retry]') as HTMLButtonElement | null;
    expect(btn).toBeTruthy();
    expect(btn?.textContent).toMatch(/Δοκίμασε ξανά|Try again/);
    unmount();
  });

  it('does not show Try again for unrelated errors', () => {
    const { unmount } = mount('syntax');
    expect(document.querySelector('[data-import-retry]')).toBeNull();
    unmount();
  });

  it('renders Try again without LanguageProvider after a failed lazy import', () => {
    const container = document.createElement('div');
    document.body.appendChild(container);
    const root = createRoot(container);
    expect(() => {
      flushSync(() =>
        root.render(
          <ErrorBoundary>
            <Boom message="Failed to fetch dynamically imported module" />
          </ErrorBoundary>,
        ),
      );
    }).not.toThrow();
    const btn = document.querySelector('[data-import-retry]') as HTMLButtonElement | null;
    expect(btn).toBeTruthy();
    expect(btn?.textContent).toMatch(/Δοκίμασε ξανά|Try again/);
    flushSync(() => root.unmount());
    container.remove();
  });
});
