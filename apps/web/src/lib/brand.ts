/**
 * The few brand colours that must be written out as values because CSS variables don't work
 * there: the generated share image (`app/opengraph-image.tsx`). They are the LIGHT-theme tokens
 * from `app/globals.css`; `brand.test.ts` checks they have not drifted from it.
 */
export const BRAND = {
  /** `--page` (light) */
  page: '#fbf7ef',
  /** `--ink` (light), also the border colour of the paper cards */
  ink: '#1d1a16',
  /** `--muted` (light) */
  muted: '#5f5a52',
  /** `--sticker-pink` (light) */
  sticker: '#fbcfe8',
  /** `--sticker-yellow` (light), used by the favicon */
  faviconBackground: '#fde68a',
} as const;
