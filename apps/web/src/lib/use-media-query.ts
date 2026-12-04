'use client';

import { useCallback, useSyncExternalStore } from 'react';

/**
 * Does `query` currently match? Returns `undefined` on the server and during hydration, because
 * the server can't know the visitor's screen. Callers use that "unknown" state to avoid guessing
 * wrong (see ViewShell). Updates live when the window is resized or rotated.
 */
export function useMediaQuery(query: string): boolean | undefined {
  const subscribe = useCallback(
    (notify: () => void) => {
      const list = window.matchMedia(query);
      list.addEventListener('change', notify);
      return () => list.removeEventListener('change', notify);
    },
    [query],
  );
  return useSyncExternalStore(
    subscribe,
    () => window.matchMedia(query).matches,
    () => undefined,
  );
}
