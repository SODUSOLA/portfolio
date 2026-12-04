import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { FontLoader } from 'three/addons/loaders/FontLoader.js';
import { describe, expect, it } from 'vitest';
import {
  clearance,
  distanceToOutline,
  insideOutline,
  outlineOf,
  type Outline,
} from './containment';

/** A 10 x 10 square with a 4 x 4 hole in the middle, like a very square "o". */
const ring = (x0: number, y0: number, x1: number, y1: number) => [
  { x: x0, y: y0 },
  { x: x1, y: y0 },
  { x: x1, y: y1 },
  { x: x0, y: y1 },
];
const donut: Outline = {
  rings: [ring(-5, -5, 5, 5), ring(-2, -2, 2, 2)],
  minX: -5,
  maxX: 5,
  minY: -5,
  maxY: 5,
};

describe('insideOutline', () => {
  it('is true in the body of the letter and false outside it', () => {
    expect(insideOutline(donut, 3.5, 0)).toBe(true);
    expect(insideOutline(donut, 0, -4)).toBe(true);
    expect(insideOutline(donut, 6, 0)).toBe(false);
    expect(insideOutline(donut, 0, 9)).toBe(false);
  });

  it('is false inside a hole', () => {
    expect(insideOutline(donut, 0, 0)).toBe(false);
    expect(insideOutline(donut, 1.9, -1.9)).toBe(false);
  });
});

describe('distanceToOutline', () => {
  it('measures to the nearest edge, from inside or out', () => {
    expect(distanceToOutline(donut, 3.5, 0)).toBeCloseTo(1.5, 10); // between the hole (2) and the edge (5)
    expect(distanceToOutline(donut, 4.5, 0)).toBeCloseTo(0.5, 10);
    expect(distanceToOutline(donut, 8, 0)).toBeCloseTo(3, 10);
  });

  it('measures to the corner when the nearest point is a corner', () => {
    expect(distanceToOutline(donut, 8, 9)).toBeCloseTo(Math.hypot(3, 4), 10);
  });
});

describe('clearance', () => {
  it('is the room around a point: positive inside, negative outside or in a hole', () => {
    expect(clearance(donut, 3.5, 0)).toBeCloseTo(1.5, 10);
    expect(clearance(donut, 8, 0)).toBeCloseTo(-3, 10);
    expect(clearance(donut, 0, 0)).toBeCloseTo(-2, 10);
  });
});

describe('outlineOf', () => {
  const font = new FontLoader().parse(
    JSON.parse(
      readFileSync(
        join(__dirname, '../../../../public/fonts/anton-tall-letters.typeface.json'),
        'utf8',
      ),
    ),
  );
  const centre = (outline: Outline) => ({
    x: (outline.minX + outline.maxX) / 2,
    y: (outline.minY + outline.maxY) / 2,
  });

  it('traces a real letter, with its middle moved to 0, 0', () => {
    const shapes = font.generateShapes('l', 4);
    const raw = outlineOf(shapes, 12, { x: 0, y: 0 });
    const outline = outlineOf(shapes, 12, centre(raw));
    expect(centre(outline).x).toBeCloseTo(0, 10);
    expect(centre(outline).y).toBeCloseTo(0, 10);
    expect(outline.maxY - outline.minY).toBeGreaterThan(2.5); // a tall letter
    expect(insideOutline(outline, 0, 0)).toBe(true); // the middle of an "l" is its stem
    expect(insideOutline(outline, 2, 0)).toBe(false);
  });

  it('knows an "o" has a hole', () => {
    const shapes = font.generateShapes('o', 4);
    const raw = outlineOf(shapes, 12, { x: 0, y: 0 });
    const outline = outlineOf(shapes, 12, centre(raw));
    expect(outline.rings.length).toBeGreaterThanOrEqual(2);
    expect(insideOutline(outline, 0, 0)).toBe(false); // the counter
    expect(insideOutline(outline, outline.maxX - 0.2, 0)).toBe(true); // the side of the ring
  });
});
