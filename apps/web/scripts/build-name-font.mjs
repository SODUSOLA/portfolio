// One-off tool: turns Anton into the small "typeface.json" file that three.js's FontLoader reads,
// for the glass letters of the welcome screen (Amendment 4, module 3; Daniel changed the font from
// Inter Black to a tall banner face in step 9a). The letters are also stretched upwards here, so
// everything built from them (glass, water, fish containment, pipes) is tall without knowing it.
//
// Why a script: three.js no longer ships ready-made fonts, and its own TTF loader fetches a library
// from the internet at runtime. So the letters are converted once, here, and the result is committed
// as `public/fonts/anton-tall-letters.typeface.json` (only A-Z, a-z and the space).
//
// To run it again (it needs two packages that are NOT dependencies of this project):
//   mkdir /tmp/fonttools && cd /tmp/fonttools && npm init -y && npm i opentype.js@1.3.4 @fontsource/anton@5.3.0
//   FONT_TOOLS=/tmp/fonttools node apps/web/scripts/build-name-font.mjs
//
// Anton is licensed under the SIL Open Font License 1.1; the licence text is committed next to the
// font files (`public/fonts/Anton-LICENSE.txt`). `public/fonts/anton-latin.woff2` is the package's
// own `anton-latin-400-normal.woff2`, copied unchanged, for the HTML name.

/* global console, process */
import { createRequire } from 'node:module';
import { readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const tools = process.env.FONT_TOOLS;
if (!tools) {
  console.error(
    'Set FONT_TOOLS to the folder where opentype.js and @fontsource/anton are installed.',
  );
  process.exit(1);
}
const require = createRequire(join(tools, 'noop.js'));
const opentype = require('opentype.js');

const here = dirname(fileURLToPath(import.meta.url));
const output = join(here, '..', 'public', 'fonts', 'anton-tall-letters.typeface.json');
const source = join(tools, 'node_modules/@fontsource/anton/files/anton-latin-400-normal.woff');

const bytes = readFileSync(source);
const font = opentype.parse(
  bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength),
);

const CHARACTERS = ' ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz';
const round = (n) => Math.round(n);

/**
 * How much taller than the original the letters are made. The same number is `NAME_STRETCH` in
 * `scene3d/font.ts` and the `scaleY` of `.welcome-name` in `globals.css` (a test checks them).
 */
const STRETCH = 1.42;
const tall = (y) => round(y * STRETCH);

/**
 * One outline in the typeface.json "o" format. Note that three.js reads the END point first, then
 * the control point(s): q = quadratic (x y cx cy), b = cubic (x y c1x c1y c2x c2y).
 */
function outline(glyph) {
  const parts = [];
  for (const c of glyph.path.commands) {
    if (c.type === 'M') parts.push('m', round(c.x), tall(c.y));
    else if (c.type === 'L') parts.push('l', round(c.x), tall(c.y));
    else if (c.type === 'Q') parts.push('q', round(c.x), tall(c.y), round(c.x1), tall(c.y1));
    else if (c.type === 'C') {
      parts.push('b', round(c.x), tall(c.y), round(c.x1), tall(c.y1), round(c.x2), tall(c.y2));
    }
    // 'Z' needs nothing: the next 'm' starts a new contour.
  }
  return parts.join(' ');
}

const glyphs = {};
for (const character of CHARACTERS) {
  const glyph = font.charToGlyph(character);
  const box = glyph.getBoundingBox();
  glyphs[character] = {
    ha: round(glyph.advanceWidth),
    x_min: round(box.x1),
    x_max: round(box.x2),
    o: outline(glyph),
  };
}

const json = {
  glyphs,
  familyName: 'Anton',
  ascender: tall(font.ascender),
  descender: tall(font.descender),
  underlinePosition: round(font.tables.post.underlinePosition),
  underlineThickness: round(font.tables.post.underlineThickness),
  boundingBox: {
    yMin: tall(font.tables.head.yMin),
    xMin: round(font.tables.head.xMin),
    yMax: tall(font.tables.head.yMax),
    xMax: round(font.tables.head.xMax),
  },
  resolution: font.unitsPerEm,
  original_font_information: {
    fullName: `Anton Regular, stretched ${STRETCH}x upwards`,
    license: 'SIL Open Font License 1.1',
  },
};

writeFileSync(output, JSON.stringify(json));
console.log(
  `wrote ${output} (${Object.keys(glyphs).length} glyphs, ${JSON.stringify(json).length} bytes)`,
);
