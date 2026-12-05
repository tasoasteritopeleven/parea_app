/** Messages Chrome, Firefox, and Safari use when a lazy route module fails to load. */
const RETRYABLE_IMPORT = /Failed to fetch dynamically imported module|error loading dynamically imported module|Importing a module script failed/i;

export const ROUTE_IMPORT_RELOAD_PREFIX = 'nakamas-route-import-reload:';

export function routeImportReloadKey(loaderId: string): string {
  return `${ROUTE_IMPORT_RELOAD_PREFIX}${loaderId}`;
}

export function isRetryableImportError(err: unknown): boolean {
  const msg = err instanceof Error ? err.message : String(err);
  return RETRYABLE_IMPORT.test(msg);
}

function safeSessionStorage(): Storage | null {
  try {
    if (typeof sessionStorage === 'undefined') return null;
    return sessionStorage;
  } catch {
    return null;
  }
}

function safeLocation(): { reload: () => void } | null {
  try {
    if (typeof window === 'undefined') return null;
    return window.location;
  } catch {
    return null;
  }
}

export function clearRouteImportReloadGuard(
  loaderId: string,
  storage?: Pick<Storage, 'removeItem'> | null,
): void {
  try {
    const store = storage === undefined ? safeSessionStorage() : storage;
    store?.removeItem(routeImportReloadKey(loaderId));
  } catch {
    /* private mode / blocked storage getter */
  }
}

export type RecoverImportDeps = {
  loc?: { reload: () => void } | null;
  storage?: Pick<Storage, 'getItem' | 'setItem'> | null;
};

/**
 * One automatic document reload after a failed lazy import so the browser
 * drops its module-map cache. Scoped to `loaderId` so a successful Login
 * import cannot clear a Home failure. A second failure of the same loader
 * in this tab stays on the error screen with the manual Try again button.
 */
export function recoverFromFailedRouteImport(
  err: unknown,
  loaderId: string,
  deps?: RecoverImportDeps,
): boolean {
  if (!isRetryableImportError(err)) return false;
  try {
    const store = deps && 'storage' in deps ? deps.storage : safeSessionStorage();
    const loc = deps && 'loc' in deps ? deps.loc : safeLocation();
    if (!store || !loc) return false;
    const key = routeImportReloadKey(loaderId);
    if (store.getItem(key) === '1') return false;
    store.setItem(key, '1');
    loc.reload();
    return true;
  } catch {
    return false;
  }
}
