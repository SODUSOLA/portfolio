'use client';

import { useCallback, useSyncExternalStore } from 'react';

/**
 * A tiny "useState that survives reloads" for small string preferences (theme, track, view).
 *
 * Built on `useSyncExternalStore`, React's hook for reading state that lives OUTSIDE React (here:
 * localStorage). Two properties matter:
 *   1. No hydration mismatch. The server (and the first client render) use `fallback`; React then
 *      re-renders with the stored value. A `useState(() => localStorage...)` would differ between
 *      server and client and warn.
 *   2. Every component using the same key stays in sync, including across browser tabs.
 *
 * Values are validated against `allowed`, so a stale or tampered localStorage entry just falls
 * back to the default. If localStorage is unavailable (Safari private mode, blocked cookies) the
 * value is kept in memory for the session instead of throwing.
 */

const PREFIX = 'portfolio:';
const listeners = new Map<string, Set<() => void>>();
const memory = new Map<string, string>();

function read(key: string): string | null {
  try {
    return window.localStorage.getItem(PREFIX + key);
  } catch {
    // localStorage is blocked: fall back to the in-memory copy kept by `write`.
    return memory.get(key) ?? null;
  }
}

function write(key: string, value: string) {
  try {
    window.localStorage.setItem(PREFIX + key, value);
    memory.delete(key); // localStorage works, so it is the single source of truth
  } catch {
    memory.set(key, value); // blocked / full: the preference still works for this visit
  }
  listeners.get(key)?.forEach((notify) => notify());
}

function subscribe(key: string, notify: () => void) {
  const set = listeners.get(key) ?? new Set();
  set.add(notify);
  listeners.set(key, set);

  // `storage` fires in OTHER tabs when they change localStorage.
  const onStorage = (event: StorageEvent) => {
    if (event.key === PREFIX + key) notify();
  };
  window.addEventListener('storage', onStorage);
  return () => {
    set.delete(notify);
    window.removeEventListener('storage', onStorage);
  };
}

/** The storage key (with prefix) for code that must read it before React runs, e.g. the theme script. */
export const storageKey = (key: string) => PREFIX + key;

export function usePersistedValue<T extends string>(
  key: string,
  allowed: readonly T[],
  fallback: T,
): [T, (value: T) => void] {
  const getSnapshot = useCallback((): T => {
    const stored = read(key);
    return allowed.includes(stored as T) ? (stored as T) : fallback;
  }, [key, allowed, fallback]);

  const value = useSyncExternalStore(
    useCallback((notify: () => void) => subscribe(key, notify), [key]),
    getSnapshot,
    () => fallback, // server snapshot
  );
  const set = useCallback((next: T) => write(key, next), [key]);
  return [value, set];
}
