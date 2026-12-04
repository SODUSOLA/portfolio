/** The simple view's centred column: about 1100px at most, with room at the sides on phones. */
export const CONTAINER = 'mx-auto w-full max-w-[71.25rem] px-4 sm:px-3';

/*
 * The page is a stack of full-width bands, one per <section>, alternately white and light grey
 * (after ouimet.info). Each section puts a CONTAINER inside.
 */

/** On <main>: whitens every other band, counting only the sections actually on the page. */
export const BANDS = '[&>section:nth-of-type(odd)]:bg-surface';

/** The space above and below a band's content. */
export const BAND = 'py-4';

/** A bordered box of ruled, striped rows, one per item (after ouimet.info's article list). */
export const LIST_BOX =
  'mt-5 divide-y divide-card-line overflow-hidden rounded-md border border-card-line bg-surface';
export const LIST_ROW = 'px-4 py-3 odd:bg-page';

/** A grey tag. */
export const PILL = 'rounded-full bg-pill px-2 py-1 text-xs leading-none font-bold text-pill-ink';

/** A card's button-like link: a thin outline that fills on hover. */
export const OUTLINE_LINK =
  'rounded-md border border-ink px-3 py-1.5 text-base hover:bg-ink hover:text-surface';

/** The name and the band headings: large and light. */
export const HEADING = 'text-4xl leading-tight font-light sm:text-[3.5rem]';
