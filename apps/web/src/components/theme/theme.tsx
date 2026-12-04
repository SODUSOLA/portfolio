'use client';

import { useEffect } from 'react';
import { storageKey, usePersistedValue } from '@/lib/persisted-value';

/** `system` = follow the OS (pure CSS, see globals.css); `light` / `dark` = the manual override. */
export const THEME_PREFERENCES = ['system', 'light', 'dark'] as const;
export type ThemePreference = (typeof THEME_PREFERENCES)[number];

const KEY = 'theme';

/**
 * Runs in <head> before the page paints (see layout.tsx). It applies a saved override
 * immediately, so a visitor who chose dark never sees a light flash while React loads.
 * It must stay tiny, dependency-free and in sync with `storageKey('theme')`.
 */
export const themeInitScript = `try{var t=localStorage.getItem(${JSON.stringify(storageKey(KEY))});if(t==='light'||t==='dark')document.documentElement.dataset.theme=t}catch(e){}`;

export function useTheme() {
  return usePersistedValue<ThemePreference>(KEY, THEME_PREFERENCES, 'system');
}

/**
 * Keeps <html data-theme> in step with the stored preference after the page has loaded
 * (the inline script only covers the first paint). Render it once, in the root layout.
 */
export function ThemeSync() {
  const [theme] = useTheme();
  useEffect(() => {
    const root = document.documentElement;
    if (theme === 'system') delete root.dataset.theme;
    else root.dataset.theme = theme;
  }, [theme]);
  return null;
}
