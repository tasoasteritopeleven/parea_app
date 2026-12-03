import { afterEach, describe, expect, it, vi } from 'vitest';
import { createRoot } from 'react-dom/client';
import { flushSync } from 'react-dom';
import { LanguageProvider } from '../../lib/LanguageProvider';
import { Modal } from './Modal';

function renderModal(onClose: () => void) {
  const container = document.createElement('div');
  document.body.appendChild(container);
  const root = createRoot(container);
  flushSync(() =>
    root.render(
      <LanguageProvider>
        <Modal open onClose={onClose} title="Πριν πας">
          <button type="button">First</button>
          <button type="button">Last</button>
        </Modal>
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

describe('Modal keyboard with the overlay stack', () => {
  afterEach(() => {
    document.body.replaceChildren();
  });

  it('closes on Escape even when focus is inside the portaled dialog', () => {
    const onClose = vi.fn();
    const { unmount } = renderModal(onClose);
    const first = document.body.querySelector('button:not([aria-label])') as HTMLButtonElement | null;
    first?.focus();
    document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
    expect(onClose).toHaveBeenCalledTimes(1);
    unmount();
  });

  it('traps Tab inside the dialog instead of leaving it', () => {
    const onClose = vi.fn();
    const offset = Object.getOwnPropertyDescriptor(HTMLElement.prototype, 'offsetParent');
    Object.defineProperty(HTMLElement.prototype, 'offsetParent', {
      configurable: true,
      get() {
        return (this as HTMLElement).parentElement;
      },
    });
    const { unmount } = renderModal(onClose);
    const panel = document.body.querySelector('[data-modal-panel]') as HTMLElement;
    const buttons = Array.from(panel.querySelectorAll('button')) as HTMLButtonElement[];
    const first = buttons[0];
    const last = buttons[buttons.length - 1];
    last.focus();
    document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Tab', bubbles: true, cancelable: true }));
    expect(document.activeElement).toBe(first);
    expect(onClose).not.toHaveBeenCalled();
    unmount();
    if (offset) Object.defineProperty(HTMLElement.prototype, 'offsetParent', offset);
  });

  it('skips controls inside inert when trapping Tab', () => {
    const onClose = vi.fn();
    const offset = Object.getOwnPropertyDescriptor(HTMLElement.prototype, 'offsetParent');
    Object.defineProperty(HTMLElement.prototype, 'offsetParent', {
      configurable: true,
      get() {
        return (this as HTMLElement).parentElement;
      },
    });
    const container = document.createElement('div');
    document.body.appendChild(container);
    const root = createRoot(container);
    flushSync(() =>
      root.render(
        <LanguageProvider>
          <Modal open onClose={onClose} title="Πριν πας">
            <button type="button">First</button>
            <button type="button">Last</button>
            <div inert>
              <button type="button">Hidden</button>
            </div>
          </Modal>
        </LanguageProvider>,
      ),
    );
    const panel = document.body.querySelector('[data-modal-panel]') as HTMLElement;
    const hidden = Array.from(panel.querySelectorAll('button')).find((b) => b.textContent === 'Hidden')!;
    const last = Array.from(panel.querySelectorAll('button')).find((b) => b.textContent === 'Last')!;
    last.focus();
    document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Tab', bubbles: true, cancelable: true }));
    expect(document.activeElement).not.toBe(hidden);
    expect(document.activeElement).not.toBe(last);
    expect((document.activeElement as HTMLElement).getAttribute('aria-label')).toBe('Κλείσιμο');
    flushSync(() => root.unmount());
    container.remove();
    if (offset) Object.defineProperty(HTMLElement.prototype, 'offsetParent', offset);
  });

  it('keeps overflow-y-auto on a flush photo sheet so tall content can scroll', () => {
    const container = document.createElement('div');
    document.body.appendChild(container);
    const root = createRoot(container);
    flushSync(() =>
      root.render(
        <LanguageProvider>
          <Modal open onClose={() => {}} title="Πριν πας" flush>
            <div style={{ height: 1600 }}>Tall</div>
          </Modal>
        </LanguageProvider>,
      ),
    );
    const panel = document.body.querySelector('[data-modal-panel]') as HTMLElement;
    const classes = panel.className.split(/\s+/);
    expect(classes).toContain('p-0');
    expect(classes).toContain('overflow-y-auto');
    expect(classes).toContain('overscroll-contain');
    expect(classes).toContain('min-h-0');
    expect(classes).not.toContain('overflow-hidden');
    flushSync(() => root.unmount());
    container.remove();
  });
});
