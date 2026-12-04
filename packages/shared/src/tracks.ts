import { z } from 'zod';
import type { Project } from './content.js';

/**
 * Daniel is positioned on two tracks, with one CV each. Content items are tagged with the
 * track(s) they belong to so the UI can filter and emphasise (`?track=backend|data`).
 */
export const trackSchema = z.enum(['backend', 'data']);
export type Track = z.infer<typeof trackSchema>;

/** Optional on most content: an item with no `tracks` is shown under every track. */
export const optionalTracks = z.array(trackSchema).min(1).optional();

/**
 * Track rules (Spec Amendment 1 §B/§D), shared so the API (`?track=`) and the web app (the
 * visitor's selected track, applied in the browser) always agree. Pure functions, no I/O.
 */

/**
 * Does one item belong under `track`? True when no track is selected, when the item is tagged with
 * that track, or when it has no `tracks` at all (untagged items show under every track).
 * The desktop canvas uses this to decide what to DIM (it never removes anything).
 */
export function matchesTrack(item: { tracks?: Track[] | undefined }, track?: Track): boolean {
  return !track || !item.tracks || item.tracks.includes(track);
}

/** Keep the items that `matchesTrack`. With no track selected nothing is filtered. */
export function filterByTrack<T extends { tracks?: Track[] | undefined }>(
  items: T[],
  track?: Track,
): T[] {
  if (!track) return items;
  return items.filter((item) => matchesTrack(item, track));
}

/**
 * With a track selected, featured projects come first, ordered by `featuredOrder[track]`
 * (a featured project with no order for that track goes after the ordered ones). Everything else
 * keeps its original array order. `Array.prototype.sort` is stable, so ties keep file order.
 */
export function sortProjectsForTrack(projects: Project[], track: Track): Project[] {
  const featured = projects
    .filter((project) => project.featured)
    .sort(
      (a, b) =>
        (a.featuredOrder?.[track] ?? Number.MAX_SAFE_INTEGER) -
        (b.featuredOrder?.[track] ?? Number.MAX_SAFE_INTEGER),
    );
  const rest = projects.filter((project) => !project.featured);
  return [...featured, ...rest];
}

/** Convenience for the web app: filter AND order projects for the selected track (or neither). */
export function projectsForTrack(projects: Project[], track?: Track): Project[] {
  const filtered = filterByTrack(projects, track);
  return track ? sortProjectsForTrack(filtered, track) : filtered;
}
