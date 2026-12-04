import type { Profile, Track } from '@portfolio/shared';

/**
 * The profile names its per-track fields after the CVs (`dataScience`), while a track value is
 * `data`. This one place translates between them.
 */
export function resumeKeyFor(track: Track): 'backend' | 'dataScience' {
  return track === 'data' ? 'dataScience' : 'backend';
}

/** Hero tagline: the selected track's own line, or the combined one for "All". */
export function taglineFor(
  profile: Pick<Profile, 'tagline' | 'taglines'>,
  track: Track | undefined,
): string {
  return track ? profile.taglines[resumeKeyFor(track)] : profile.tagline;
}

/** The two CVs as the simple view names them. The profile's longer label goes in the tooltip. */
export const RESUME_LINKS = [
  { key: 'backend', text: 'Backend CV' },
  { key: 'dataScience', text: 'Data Science CV' },
] as const;
