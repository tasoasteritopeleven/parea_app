import { useEffect, useState } from 'react';

/**
 * Floating buttons step aside while the page scrolls down and come back on the
 * first scroll up, or near the top. Reads the app's scroll container
 * (#main-content). `resetKey` (usually the pathname) shows them again on a new page.
 */
export function useHideOnScrollDown(resetKey: string, threshold = 120): boolean {
  const [hidden, setHidden] = useState(false);
  useEffect(() => {
    setHidden(false);
    const main = document.getElementById('main-content');
    if (!main) return;
    let last = main.scrollTop;
    const onScroll = () => {
      const y = main.scrollTop;
      if (Math.abs(y - last) < 8) return;
      setHidden(y > last && y > threshold);
      last = y;
    };
    main.addEventListener('scroll', onScroll, { passive: true });
    return () => main.removeEventListener('scroll', onScroll);
  }, [resetKey, threshold]);
  return hidden;
}
