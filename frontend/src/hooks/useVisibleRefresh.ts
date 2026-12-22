import { useEffect } from 'react';

/** Foreground polling interval, same as the mobile app. */
const REFRESH_MS = 30_000;

/**
 * Calls `refresh` when the window regains focus or visibility, and every 30 s
 * while the tab is visible. Pass a stable callback (`useCallback`).
 */
export function useVisibleRefresh(refresh: () => void) {
  useEffect(() => {
    const run = () => {
      if (document.visibilityState === 'visible') refresh();
    };
    const timer = window.setInterval(run, REFRESH_MS);
    window.addEventListener('focus', run);
    document.addEventListener('visibilitychange', run);
    return () => {
      window.clearInterval(timer);
      window.removeEventListener('focus', run);
      document.removeEventListener('visibilitychange', run);
    };
  }, [refresh]);
}
