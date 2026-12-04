import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it, vi } from 'vitest';
import { FontLoader } from 'three/addons/loaders/FontLoader.js';
import { loadNameFont, NAME_FONT_URL, NAME_STRETCH } from './font';

const fontText = readFileSync(
  join(__dirname, '../../../../public/fonts/anton-tall-letters.typeface.json'),
  'utf8',
);

/** A `fetch` that answers with the given body and status, and remembers what it was asked. */
const answer = (body: string, status = 200) =>
  vi.fn(async () => new Response(body, { status })) as unknown as typeof fetch & {
    mock: { calls: unknown[][] };
  };

describe('loadNameFont', () => {
  it('fetches the font from public/fonts and parses it', async () => {
    const fetcher = answer(fontText);
    const font = await loadNameFont(undefined, fetcher);
    expect(fetcher.mock.calls[0]![0]).toBe(NAME_FONT_URL);
    expect(NAME_FONT_URL).toBe('/fonts/anton-tall-letters.typeface.json');
    expect(font.data.familyName).toBe('Anton');
    // It can draw a letter: an "O" is an outline with a hole in it.
    expect(font.generateShapes('O', 4)).toHaveLength(1);
  });

  it('rejects when the file is missing', async () => {
    await expect(loadNameFont('/nope.json', answer('Not found', 404))).rejects.toThrow(/404/);
  });

  it('rejects a file that is not a font, instead of failing later while drawing', async () => {
    await expect(loadNameFont('/x.json', answer('{"hello":1}'))).rejects.toThrow(/typeface/);
    await expect(loadNameFont('/x.json', answer('null'))).rejects.toThrow(/typeface/);
  });
});

describe('the committed font file', () => {
  const data = JSON.parse(fontText) as {
    glyphs: Record<string, { ha: number; o: string }>;
    resolution: number;
  };

  it('has every letter of the alphabet, both cases, and the space', () => {
    const wanted = [...' ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz'];
    expect(wanted.filter((char) => !data.glyphs[char])).toEqual([]);
  });

  it('can draw the name as it is spelled in the profile', () => {
    for (const char of 'OluwasemiloreOdusola')
      expect(data.glyphs[char]!.o.length).toBeGreaterThan(10);
  });

  it('is tall: the letters are far taller than they are wide, stretched by NAME_STRETCH', () => {
    const font = new FontLoader().parse(data as never);
    const box = (char: string) => {
      const points = font.generateShapes(char, 1).flatMap((shape) => shape.getPoints(12));
      const xs = points.map((p) => p.x);
      const ys = points.map((p) => p.y);
      return {
        width: Math.max(...xs) - Math.min(...xs),
        height: Math.max(...ys) - Math.min(...ys),
      };
    };
    const o = box('O');
    expect(o.height / o.width).toBeGreaterThan(2.5);
    // Anton's flat capitals are 0.859 of the font size before stretching.
    expect(box('E').height).toBeCloseTo(0.859 * NAME_STRETCH, 1);
  });

  it('is the same stretch the HTML name is drawn with', () => {
    const css = readFileSync(join(__dirname, '../../../app/globals.css'), 'utf8');
    const rule = /\.welcome-name \{([^}]*)\}/.exec(css)?.[1] ?? '';
    expect(rule).toContain(`transform: scaleY(${NAME_STRETCH})`);
    const script = readFileSync(join(__dirname, '../../../../scripts/build-name-font.mjs'), 'utf8');
    expect(script).toContain(`const STRETCH = ${NAME_STRETCH};`);
  });

  it('stays small, because it is a download (well under 100 KB)', () => {
    expect(fontText.length).toBeLessThan(100_000);
  });

  it('ships with the licence of the font it came from', () => {
    const licence = readFileSync(
      join(__dirname, '../../../../public/fonts/Anton-LICENSE.txt'),
      'utf8',
    );
    expect(licence).toMatch(/SIL Open Font License/);
  });
});
