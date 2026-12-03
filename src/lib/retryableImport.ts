/** Messages Chrome, Firefox, and Safari use when a lazy route module fails to load. */
const RETRYABLE_IMPORT = /Failed to fetch dynamically imported module|error loading dynamically imported module|Importing a module script failed/i;

export const ROUTE_IMPORT_RELOAD_KEY = 'nakamas-route-import-reload';

export function isRetryableImportError(err: unknown): boolean {
  const msg = err instanceof Error ? err.message : String(err);
  return RETRYABLE_IMPORT.test(msg);
}

export function clearRouteImportReloadGuard(
  storage: Pick<Storage, 'removeItem'> | null = typeof sessionStorage === 'undefined' ? null : sessionStorage,
): void {
  try {
    storage?.removeItem(ROUTE_IMPORT_RELOAD_KEY);
  } catch {
    /* private mode */
  }
}

/**
 * One automatic document reload after a failed lazy import so the browser
 * drops its module-map cache. A second failure in the same tab stays on
 * the error screen with the manual Try again button.
 */
export function recoverFromFailedRouteImport(
  err: unknown,
  loc: { reload: () => void } | null = typeof window === 'undefined' ? null : window.location,
  storage: Pick<Storage, 'getItem' | 'setItem'> | null = typeof sessionStorage === 'undefined'
    ? null
    : sessionStorage,
): boolean {
  if (!isRetryableImportError(err) || !loc || !storage) return false;
  try {
    if (storage.getItem(ROUTE_IMPORT_RELOAD_KEY) === '1') return false;
    storage.setItem(ROUTE_IMPORT_RELOAD_KEY, '1');
  } catch {
    return false;
  }
  loc.reload();
  return true;
}
