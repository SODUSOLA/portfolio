'use client';

import { THEME_PREFERENCES, useTheme, type ThemePreference } from './theme';

const LABELS: Record<ThemePreference, string> = {
  system: 'System',
  light: 'Light',
  dark: 'Dark',
};

/**
 * Three-way theme control. "System" is the default and follows the OS; Light/Dark override it
 * until the visitor picks System again. `aria-pressed` tells screen readers which one is active.
 */
export function ThemeToggle() {
  const [theme, setTheme] = useTheme();
  return (
    <div
      role="group"
      aria-label="Colour theme"
      className="inline-flex rounded-full border border-line p-0.5 text-sm"
    >
      {THEME_PREFERENCES.map((option) => (
        <button
          key={option}
          type="button"
          aria-pressed={theme === option}
          onClick={() => setTheme(option)}
          className="rounded-full px-3 py-1 text-muted transition-colors hover:text-ink aria-pressed:bg-accent aria-pressed:text-accent-ink"
        >
          {LABELS[option]}
        </button>
      ))}
    </div>
  );
}
