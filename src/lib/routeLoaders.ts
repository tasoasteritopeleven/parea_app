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

export type RetryDynamicImportOptions = {
  loaderId?: string;
  recover?: (err: unknown) => boolean;
  /** Prefetch/hover must stay best-effort. Only the active route reloads. */
  reloadOnExhausted?: boolean;
};

/** Cloudflare / Vite HMR can drop the first fetch of a lazy page; retry before React.lazy caches the rejection. */
export async function retryDynamicImport<T>(
  loader: () => Promise<T>,
  delaysMs: readonly number[] = [200, 800],
  opts: RetryDynamicImportOptions = {},
): Promise<T> {
  const loaderId = opts.loaderId ?? 'route';
  const reloadOnExhausted = opts.reloadOnExhausted !== false;
  const recover = opts.recover ?? ((err: unknown) => recoverFromFailedRouteImport(err, loaderId));
  let last: unknown;
  for (let attempt = 0; attempt <= delaysMs.length; attempt += 1) {
    try {
      const mod = await loader();
      clearRouteImportReloadGuard(loaderId);
      return mod;
    } catch (err) {
      last = err;
      if (!isRetryableImportError(err)) throw err;
      if (attempt === delaysMs.length) {
        if (reloadOnExhausted) recover(err);
        throw err;
      }
      await new Promise((resolve) => setTimeout(resolve, delaysMs[attempt]));
    }
  }
  if (reloadOnExhausted) recover(last);
  throw last;
}

type RouteLoadOpts = { reloadOnExhausted?: boolean };

function loadPage<M>(loaderId: string, importer: () => Promise<M>): (opts?: RouteLoadOpts) => Promise<M> {
  return (opts) =>
    retryDynamicImport(importer, [200, 800], {
      loaderId,
      reloadOnExhausted: opts?.reloadOnExhausted !== false,
    });
}

export const routeLoaders = {
  home: loadPage('home', () => import('../pages/Home')),
  notFound: loadPage('notFound', () => import('../pages/not-found')),
  eventDetail: loadPage('eventDetail', () => import('../pages/EventDetail')),
  plans: loadPage('plans', () => import('../pages/Plans')),
  trustCenter: loadPage('trustCenter', () => import('../pages/TrustCenter')),
  profile: loadPage('profile', () => import('../pages/Profile')),
  adminDashboard: loadPage('adminDashboard', () => import('../pages/AdminDashboard')),
  organizerDashboard: loadPage('organizerDashboard', () => import('../pages/OrganizerDashboard')),
  joinGroupFlow: loadPage('joinGroupFlow', () => import('../components/groups/JoinGroupFlow')),
  groupChat: loadPage('groupChat', () => import('../pages/GroupChat')),
  organizerProfile: loadPage('organizerProfile', () => import('../pages/OrganizerProfile')),
  notifications: loadPage('notifications', () => import('../pages/Notifications')),
  categories: loadPage('categories', () => import('../pages/Categories')),
  nearbyGroups: loadPage('nearbyGroups', () => import('../pages/NearbyGroups')),
  history: loadPage('history', () => import('../pages/History')),
  savedEvents: loadPage('savedEvents', () => import('../pages/SavedEvents')),
  reportIssue: loadPage('reportIssue', () => import('../pages/ReportIssue')),
  postEventFeedback: loadPage('postEventFeedback', () => import('../pages/PostEventFeedback')),
  login: loadPage('login', () => import('../pages/Login')),
  myCalendar: loadPage('myCalendar', () => import('../pages/MyCalendar')),
  myConnections: loadPage('myConnections', () => import('../pages/MyConnections')),
  inbox: loadPage('inbox', () => import('../pages/Inbox')),
  createEventFlow: loadPage('createEventFlow', () => import('../pages/CreateEventFlow')),
  wallet: loadPage('wallet', () => import('../pages/Wallet')),
  verificationCenter: loadPage('verificationCenter', () => import('../pages/VerificationCenter')),
  settingsAndPrivacy: loadPage('settingsAndPrivacy', () => import('../pages/SettingsAndPrivacy')),
  helpCenter: loadPage('helpCenter', () => import('../pages/HelpCenter')),
  achievements: loadPage('achievements', () => import('../pages/Achievements')),
  leaderboard: loadPage('leaderboard', () => import('../pages/Leaderboard')),
  challenges: loadPage('challenges', () => import('../pages/Challenges')),
  onboarding: loadPage('onboarding', () => import('../pages/Onboarding')),
  buddySeek: loadPage('buddySeek', () => import('../pages/BuddySeek')),
  wall: loadPage('wall', () => import('../pages/Wall')),
  personProfile: loadPage('personProfile', () => import('../pages/PersonProfile')),
  // Φ27 — outings
  ourNight: loadPage('ourNight', () => import('../pages/OurNight')),
  collections: loadPage('collections', () => import('../pages/Collections')),
  tags: loadPage('tags', () => import('../pages/Tags')),
  invitePublic: loadPage('invitePublic', () => import('../pages/InvitePublic')),
  inviteReply: loadPage('inviteReply', () => import('../pages/InviteReply')),
  venueHold: loadPage('venueHold', () => import('../pages/VenueHold')),
  organizerEmbed: loadPage('organizerEmbed', () => import('../pages/OrganizerEmbed')),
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
  const pending = routeLoaders[key]({ reloadOnExhausted: false }).catch(() => {
    started.delete(key);
  });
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
