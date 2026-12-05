import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  clearRouteImportReloadGuard,
  isRetryableImportError,
  recoverFromFailedRouteImport,
  routeImportReloadKey,
} from './retryableImport';

const IMPORT_ERR = new TypeError('Importing a module script failed.');
const FETCH_ERR = new TypeError('Failed to fetch dynamically imported module');

function blockSessionStorage(): () => void {
  const original = Object.getOwnPropertyDescriptor(window, 'sessionStorage');
  Object.defineProperty(window, 'sessionStorage', {
    configurable: true,
    get() {
      throw new DOMException('The operation is insecure.', 'SecurityError');
    },
  });
  return () => {
    if (original) Object.defineProperty(window, 'sessionStorage', original);
  };
}

describe('isRetryableImportError', () => {
  it('matches Chrome, Firefox, and Safari module-load failures', () => {
    expect(isRetryableImportError(new TypeError('Failed to fetch dynamically imported module: https://x/src/pages/Home.tsx'))).toBe(true);
    expect(isRetryableImportError(new TypeError('error loading dynamically imported module'))).toBe(true);
    expect(isRetryableImportError(new TypeError('Importing a module script failed.'))).toBe(true);
    expect(isRetryableImportError(new Error('syntax'))).toBe(false);
  });
});

describe('recoverFromFailedRouteImport', () => {
  afterEach(() => {
    try {
      sessionStorage.removeItem(routeImportReloadKey('home'));
      sessionStorage.removeItem(routeImportReloadKey('login'));
    } catch {
      /* blocked */
    }
  });

  it('reloads the document once per loader, then leaves a later failure for Try again', () => {
    const loc = { reload: vi.fn() };
    const store = sessionStorage;
    expect(recoverFromFailedRouteImport(IMPORT_ERR, 'home', { loc, storage: store })).toBe(true);
    expect(loc.reload).toHaveBeenCalledOnce();
    expect(store.getItem(routeImportReloadKey('home'))).toBe('1');
    expect(recoverFromFailedRouteImport(IMPORT_ERR, 'home', { loc, storage: store })).toBe(false);
    expect(loc.reload).toHaveBeenCalledOnce();
    clearRouteImportReloadGuard('home', store);
    expect(recoverFromFailedRouteImport(IMPORT_ERR, 'home', { loc, storage: store })).toBe(true);
    expect(loc.reload).toHaveBeenCalledTimes(2);
  });

  it('keeps an injectable fake storage when sessionStorage is blocked', () => {
    const restore = blockSessionStorage();
    const loc = { reload: vi.fn() };
    const store = {
      getItem: vi.fn().mockReturnValue(null),
      setItem: vi.fn(),
      removeItem: vi.fn(),
    };
    expect(recoverFromFailedRouteImport(IMPORT_ERR, 'home', { loc, storage: store })).toBe(true);
    expect(store.setItem).toHaveBeenCalledWith(routeImportReloadKey('home'), '1');
    expect(loc.reload).toHaveBeenCalledOnce();
    expect(() => clearRouteImportReloadGuard('home', store)).not.toThrow();
    expect(store.removeItem).toHaveBeenCalledWith(routeImportReloadKey('home'));
    restore();
  });

  it('does not throw when the sessionStorage getter is blocked', () => {
    const restore = blockSessionStorage();
    const loc = { reload: vi.fn() };
    expect(() => clearRouteImportReloadGuard('home')).not.toThrow();
    expect(recoverFromFailedRouteImport(IMPORT_ERR, 'home', { loc })).toBe(false);
    expect(loc.reload).not.toHaveBeenCalled();
    restore();
  });
});

describe('retryDynamicImport recovery scope', () => {
  afterEach(() => {
    try {
      sessionStorage.removeItem(routeImportReloadKey('home'));
      sessionStorage.removeItem(routeImportReloadKey('login'));
    } catch {
      /* blocked */
    }
  });

  it('does not reload Login after a later Home failure when Login succeeded between two documents', async () => {
    const { retryDynamicImport } = await import('./routeLoaders');
    const store = sessionStorage;
    const document1 = { reload: vi.fn() };
    const document2 = { reload: vi.fn() };
    const dropHome = () => Promise.reject(FETCH_ERR);

    await expect(
      retryDynamicImport(dropHome, [], {
        loaderId: 'home',
        recover: (err) => recoverFromFailedRouteImport(err, 'home', { loc: document1, storage: store }),
      }),
    ).rejects.toBe(FETCH_ERR);
    expect(document1.reload).toHaveBeenCalledOnce();
    expect(store.getItem(routeImportReloadKey('home'))).toBe('1');

    await expect(
      retryDynamicImport(() => Promise.resolve({ default: 'Login' }), [], { loaderId: 'login' }),
    ).resolves.toEqual({ default: 'Login' });
    expect(store.getItem(routeImportReloadKey('home'))).toBe('1');

    await expect(
      retryDynamicImport(dropHome, [], {
        loaderId: 'home',
        recover: (err) => recoverFromFailedRouteImport(err, 'home', { loc: document2, storage: store }),
      }),
    ).rejects.toBe(FETCH_ERR);
    expect(document2.reload).not.toHaveBeenCalled();
    expect(document1.reload).toHaveBeenCalledOnce();
  });
});
