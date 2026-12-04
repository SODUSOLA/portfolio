'use client';

import { useCallback } from 'react';
import { usePersistedValue } from '@/lib/persisted-value';
import { leaveReleaseLink } from './release-link';

const VIEW_PREFERENCES = ['auto', 'simple'] as const;
type ViewPreference = (typeof VIEW_PREFERENCES)[number];

/**
 * Which view a desktop visitor wants: `auto` (the canvas) or `simple`. Kept apart from ViewShell
 * so the simple view can change it without importing anything that loads the canvas. Choosing
 * either also ends a visit that a release link had brought to the simple view.
 */
export function useViewPreference() {
  const [preference, save] = usePersistedValue('view', VIEW_PREFERENCES, 'auto');
  const choose = useCallback(
    (next: ViewPreference) => {
      leaveReleaseLink();
      save(next);
    },
    [save],
  );
  return [preference, choose] as const;
}
