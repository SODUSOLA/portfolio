'use client';

import { trackSchema, type Track } from '@portfolio/shared';
import { usePersistedValue } from '@/lib/persisted-value';

/** `all` = no track chosen yet (show everything). The two real tracks come from the shared schema. */
const TRACK_CHOICES = ['all', ...trackSchema.options] as const;
export type TrackChoice = (typeof TRACK_CHOICES)[number];

/**
 * The visitor's chosen track (Spec Amendment 1): persisted, shared by both views.
 * Returns `track` as `undefined` when "all", which is exactly what `filterByTrack` expects.
 */
export function useTrack(): {
  track: Track | undefined;
  choice: TrackChoice;
  setChoice: (choice: TrackChoice) => void;
} {
  const [choice, setChoice] = usePersistedValue<TrackChoice>('track', TRACK_CHOICES, 'all');
  return { track: choice === 'all' ? undefined : choice, choice, setChoice };
}

export const TRACK_LABELS: Record<TrackChoice, string> = {
  all: 'All',
  backend: 'Backend',
  data: 'Data Science',
};

export { TRACK_CHOICES };
