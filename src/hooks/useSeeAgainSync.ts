import { useEffect } from 'react';
import { useStore } from '../store';

/** Every few minutes while the app is open, and whenever it comes back to the front. */
const POLL_MS = 3 * 60_000;

/**
 * «Ξανά μαζί»: learn matches made on other devices — e.g. you marked someone
 * last night and they marked you this morning. Each match is announced once.
 * On static hosting there is no API: each call answers «nothing» at once
 * (index.html is not JSON), so the poll costs one tiny request.
 */
export function useSeeAgainSync(): void {
  const userId = useStore((s) => s.currentUser?.id ?? null);
  const sync = useStore((s) => s.syncSeeAgainMatches);

  useEffect(() => {
    if (!userId) return;
    let alive = true;
    const run = () => {
      if (!alive || document.visibilityState !== 'visible') return;
      void sync();
    };
    const onVisible = () => {
      if (document.visibilityState === 'visible') run();
    };
    run();
    const timer = window.setInterval(run, POLL_MS);
    document.addEventListener('visibilitychange', onVisible);
    return () => {
      alive = false;
      window.clearInterval(timer);
      document.removeEventListener('visibilitychange', onVisible);
    };
  }, [userId, sync]);
}
