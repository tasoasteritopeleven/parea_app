/**
 * One loader per lazy page. App.tsx builds React.lazy() from these and the
 * prefetcher reuses them, so a prefetched page opens without waiting.
 */
import {
  clearRouteImportReloadGuard,
  isRetryableImportError,
  recoverFromFailedRouteImport,
} from './retryableImport';

export { isRetryableImportError } from './retryableImport';

/** Cloudflare / Vite HMR can drop the first fetch of a lazy page; retry before React.lazy caches the rejection. */
export async function retryDynamicImport<T>(
  loader: () => Promise<T>,
  delaysMs: readonly number[] = [200, 800],
  recover: (err: unknown) => boolean = recoverFromFailedRouteImport,
): Promise<T> {
  let last: unknown;
  for (let attempt = 0; attempt <= delaysMs.length; attempt += 1) {
    try {
      const mod = await loader();
      clearRouteImportReloadGuard();
      return mod;
    } catch (err) {
      last = err;
      if (!isRetryableImportError(err)) throw err;
      if (attempt === delaysMs.length) {
        recover(err);
        throw err;
      }
      await new Promise((resolve) => setTimeout(resolve, delaysMs[attempt]));
    }
  }
  recover(last);
  throw last;
}

function loadPage<M>(importer: () => Promise<M>): () => Promise<M> {
  return () => retryDynamicImport(importer);
}

export const routeLoaders = {
  home: loadPage(() => import('../pages/Home')),
  notFound: loadPage(() => import('../pages/not-found')),
  eventDetail: loadPage(() => import('../pages/EventDetail')),
  plans: loadPage(() => import('../pages/Plans')),
  trustCenter: loadPage(() => import('../pages/TrustCenter')),
  profile: loadPage(() => import('../pages/Profile')),
  adminDashboard: loadPage(() => import('../pages/AdminDashboard')),
  organizerDashboard: loadPage(() => import('../pages/OrganizerDashboard')),
  joinGroupFlow: loadPage(() => import('../components/groups/JoinGroupFlow')),
  groupChat: loadPage(() => import('../pages/GroupChat')),
  organizerProfile: loadPage(() => import('../pages/OrganizerProfile')),
  notifications: loadPage(() => import('../pages/Notifications')),
  categories: loadPage(() => import('../pages/Categories')),
  nearbyGroups: loadPage(() => import('../pages/NearbyGroups')),
  history: loadPage(() => import('../pages/History')),
  savedEvents: loadPage(() => import('../pages/SavedEvents')),
  reportIssue: loadPage(() => import('../pages/ReportIssue')),
  postEventFeedback: loadPage(() => import('../pages/PostEventFeedback')),
  login: loadPage(() => import('../pages/Login')),
  myCalendar: loadPage(() => import('../pages/MyCalendar')),
  myConnections: loadPage(() => import('../pages/MyConnections')),
  inbox: loadPage(() => import('../pages/Inbox')),
  createEventFlow: loadPage(() => import('../pages/CreateEventFlow')),
  wallet: loadPage(() => import('../pages/Wallet')),
  verificationCenter: loadPage(() => import('../pages/VerificationCenter')),
  settingsAndPrivacy: loadPage(() => import('../pages/SettingsAndPrivacy')),
  helpCenter: loadPage(() => import('../pages/HelpCenter')),
  achievements: loadPage(() => import('../pages/Achievements')),
  leaderboard: loadPage(() => import('../pages/Leaderboard')),
  challenges: loadPage(() => import('../pages/Challenges')),
  onboarding: loadPage(() => import('../pages/Onboarding')),
  buddySeek: loadPage(() => import('../pages/BuddySeek')),
  wall: loadPage(() => import('../pages/Wall')),
  personProfile: loadPage(() => import('../pages/PersonProfile')),
  // Φ27 — outings
  ourNight: loadPage(() => import('../pages/OurNight')),
  collections: loadPage(() => import('../pages/Collections')),
  tags: loadPage(() => import('../pages/Tags')),
  invitePublic: loadPage(() => import('../pages/InvitePublic')),
  inviteReply: loadPage(() => import('../pages/InviteReply')),
  venueHold: loadPage(() => import('../pages/VenueHold')),
  organizerEmbed: loadPage(() => import('../pages/OrganizerEmbed')),
} as const;

export type RouteKey = keyof typeof routeLoaders;

/** Which page a path opens (same matching order as the router). */
const PATH_KEYS: Array<[RegExp, RouteKey]> = [
  [/^\/$/, 'home'],
  [/^\/events\/[^/]+\/join$/, 'joinGroupFlow'],
  [/^\/events\/[^/]+$/, 'eventDetail'],
  [/^\/categories$/, 'categories'],
  [/^\/nearby$/, 'nearbyGroups'],
  [/^\/(agenda|calendar)$/, 'myCalendar'],
  [/^\/plans$/, 'plans'],
  [/^\/buddy-seek$/, 'buddySeek'],
  [/^\/history\/feedback\//, 'postEventFeedback'],
  [/^\/history$/, 'history'],
  [/^\/saved$/, 'savedEvents'],
  [/^\/connections$/, 'myConnections'],
  [/^\/chats$/, 'inbox'],
  [/^\/chat\//, 'groupChat'],
  [/^\/leaderboard$/, 'leaderboard'],
  [/^\/challenges$/, 'challenges'],
  [/^\/achievements$/, 'achievements'],
  [/^\/manage$/, 'organizerDashboard'],
  [/^\/create$/, 'createEventFlow'],
  [/^\/wallet$/, 'wallet'],
  [/^\/verification$/, 'verificationCenter'],
  [/^\/trust$/, 'trustCenter'],
  [/^\/report$/, 'reportIssue'],
  [/^\/profile$/, 'profile'],
  [/^\/notifications$/, 'notifications'],
  [/^\/settings$/, 'settingsAndPrivacy'],
  [/^\/help$/, 'helpCenter'],
  [/^\/organizer\//, 'organizerProfile'],
  [/^\/wall$/, 'wall'],
  [/^\/u\//, 'personProfile'],
  [/^\/night\//, 'ourNight'],
  [/^\/collections(\/|$)/, 'collections'],
  [/^\/tags(\/|$)/, 'tags'],
  [/^\/i\/[^/]+\/r$/, 'inviteReply'],
  [/^\/venue\/[^/]+$/, 'venueHold'],
  [/^\/i\//, 'invitePublic'],
  [/^\/embed\/organizer\//, 'organizerEmbed'],
  [/^\/admin$/, 'adminDashboard'],
  [/^\/onboarding$/, 'onboarding'],
  [/^\/login$/, 'login'],
];

export function routeKeyForPath(path: string): RouteKey | null {
  const clean = path.split(/[?#]/)[0];
  return PATH_KEYS.find(([re]) => re.test(clean))?.[1] ?? null;
}

const started = new Map<RouteKey, Promise<unknown>>();

/** Start downloading a page's code (once). Safe to call on hover, focus or idle. */
export function prefetchPath(path: string): Promise<unknown> {
  const key = routeKeyForPath(path);
  if (!key) return Promise.resolve();
  const existing = started.get(key);
  if (existing) return existing;
  const pending = routeLoaders[key]().catch(() => { started.delete(key); });
  started.set(key, pending);
  return pending;
}

/** Prefetch when the browser is idle; skipped on data-saver and very slow links. */
export function prefetchWhenIdle(paths: string[]): () => void {
  if (typeof window === 'undefined') return () => undefined;
  const connection = (navigator as Navigator & { connection?: { saveData?: boolean; effectiveType?: string } }).connection;
  if (connection?.saveData || /(^|-)2g$/.test(connection?.effectiveType ?? '')) return () => undefined;
  const queue = [...paths];
  let cancelled = false;
  let idleId: number | undefined;
  let timer: ReturnType<typeof setTimeout> | undefined;
  const schedule = (delay: number) => {
    if (cancelled || !queue.length) return;
    if (typeof window.requestIdleCallback === 'function') {
      idleId = window.requestIdleCallback(run, { timeout: 4000 });
    } else {
      timer = globalThis.setTimeout(run, delay);
    }
  };
  const run = () => {
    if (cancelled) return;
    void Promise.all(queue.splice(0, 2).map(prefetchPath)).then(() => schedule(250));
  };
  schedule(1500);
  return () => {
    cancelled = true;
    if (idleId !== undefined) window.cancelIdleCallback(idleId);
    if (timer !== undefined) globalThis.clearTimeout(timer);
  };
}
