/**
 * Base URL of the API. `NEXT_PUBLIC_` variables are inlined into the browser bundle at build time,
 * which is what we want here (the browser calls the API too, from step 7). Nothing secret may
 * ever use this prefix.
 */
export const API_URL = (process.env.NEXT_PUBLIC_API_URL ?? 'http://localhost:4000').replace(
  /\/+$/,
  '',
);

/**
 * Where the canvas is the default: desktops and tablets, and a phone asked for the desktop site.
 * Phones get the simple view, also when turned sideways, which is what the height is for.
 * globals.css repeats this query (`canvas-capable` and the pending-view rule).
 */
export const DESKTOP_QUERY = '(min-width: 768px) and (min-height: 500px)';

/**
 * The welcome screen (Amendment 4) is for tablets and up. Phones skip it and open straight on the
 * simple view, by Daniel's decision.
 */
export const WELCOME_QUERY = '(min-width: 768px)';

/** Visitors who asked their device for less motion. */
export const REDUCED_MOTION_QUERY = '(prefers-reduced-motion: reduce)';
