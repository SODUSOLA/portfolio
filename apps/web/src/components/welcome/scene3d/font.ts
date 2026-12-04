import { FontLoader, type Font } from 'three/addons/loaders/FontLoader.js';

/**
 * The font for the glass letters (Amendment 4, module 3): Anton, a tall banner face (step 9a),
 * stretched upwards and converted once into three.js's "typeface.json" format by
 * `apps/web/scripts/build-name-font.mjs` (A-Z, a-z and the space only, about 18 KB). It is fetched
 * when the welcome opens, never with the page.
 */
export const NAME_FONT_URL = '/fonts/anton-tall-letters.typeface.json';

/**
 * How much taller than the original Anton the letters are. The font file has it built in (the
 * script above holds the same number), and the HTML name gets it as `scaleY` in `globals.css`.
 */
export const NAME_STRETCH = 1.42;

/** Fetches and parses the font. Rejects if the file is missing or is not a font. */
export async function loadNameFont(
  url: string = NAME_FONT_URL,
  fetcher: typeof fetch = fetch,
): Promise<Font> {
  const response = await fetcher(url);
  if (!response.ok) throw new Error(`Could not load the name font (${response.status})`);
  const data = await response.json();
  if (!data || typeof data !== 'object' || !('glyphs' in data) || !('resolution' in data)) {
    throw new Error('The name font file is not a typeface.json font');
  }
  return new FontLoader().parse(data);
}

export type { Font };
