'use client';

import { useCallback, useSyncExternalStore } from 'react';

/**
 * Where the admin key lives once entered: `sessionStorage`, so it survives a reload of this tab
 * and is forgotten when the tab closes. "Lock" removes it sooner. It is never put in
 * `localStorage`, a cookie or an address.
 */
export const ADMIN_KEY_STORAGE = 'portfolio:admin-key';

const listeners = new Set<() => void>();
/** Used only where the browser blocks storage. */
let memory: string | null = null;

function read(): string | null {
  try {
    return window.sessionStorage.getItem(ADMIN_KEY_STORAGE);
  } catch {
    return memory;
  }
}

function write(key: string | null) {
  memory = key;
  try {
    if (key === null) window.sessionStorage.removeItem(ADMIN_KEY_STORAGE);
    else window.sessionStorage.setItem(ADMIN_KEY_STORAGE, key);
  } catch {
    // Blocked storage: `memory` keeps the key until the page is left.
  }
  listeners.forEach((notify) => notify());
}

function subscribe(notify: () => void) {
  listeners.add(notify);
  return () => {
    listeners.delete(notify);
  };
}

/** `undefined` until the browser has been asked (the server cannot know), then the key or `null`. */
export function useAdminKey(): [string | null | undefined, (key: string | null) => void] {
  const key = useSyncExternalStore<string | null | undefined>(subscribe, read, () => undefined);
  const set = useCallback((next: string | null) => write(next), []);
  return [key, set];
}
