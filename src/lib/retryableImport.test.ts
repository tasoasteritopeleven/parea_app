import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  clearRouteImportReloadGuard,
  isRetryableImportError,
  recoverFromFailedRouteImport,
  ROUTE_IMPORT_RELOAD_KEY,
} from './retryableImport';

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
    sessionStorage.removeItem(ROUTE_IMPORT_RELOAD_KEY);
  });

  it('reloads the document once, then leaves a later failure for Try again', () => {
    const loc = { reload: vi.fn() };
    const store = sessionStorage;
    const err = new TypeError('Importing a module script failed.');
    expect(recoverFromFailedRouteImport(err, loc, store)).toBe(true);
    expect(loc.reload).toHaveBeenCalledOnce();
    expect(store.getItem(ROUTE_IMPORT_RELOAD_KEY)).toBe('1');
    expect(recoverFromFailedRouteImport(err, loc, store)).toBe(false);
    expect(loc.reload).toHaveBeenCalledOnce();
    clearRouteImportReloadGuard(store);
    expect(recoverFromFailedRouteImport(err, loc, store)).toBe(true);
    expect(loc.reload).toHaveBeenCalledTimes(2);
  });
});
