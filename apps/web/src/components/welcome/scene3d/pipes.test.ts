import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import type { Vector3 } from 'three';
import { FontLoader } from 'three/addons/loaders/FontLoader.js';
import { describe, expect, it } from 'vitest';
import { insideOutline, outlineOf } from './containment';
import {
  LEVEL_SPACING,
  PORT_SPACING,
  TUBE_RADIUS,
  TUBE_TUCK,
  curveThrough,
  footPort,
  planPipes,
  type Point2,
} from './pipes';
import { createTanks } from './tanks';

const font = new FontLoader().parse(
  JSON.parse(
    readFileSync(
      join(__dirname, '../../../../public/fonts/anton-tall-letters.typeface.json'),
      'utf8',
    ),
  ),
);
const tanks = createTanks({ font, lines: ['OLUWASEMILORE'], quality: 'high' });
const outlines = tanks.letters.map((letter) => outlineOf(letter.shapes, 12, letter.centre));
const letterAt = (char: string) => tanks.letters.findIndex((letter) => letter.char === char);

/** The foot of every letter in the name, in group space (where its tube arrives). */
const feet: Point2[] = tanks.letters.map((letter, i) => {
  const port = footPort(outlines[i]!);
  return { x: letter.mesh.position.x + port.x, y: letter.mesh.position.y + port.y };
});

describe('footPort', () => {
  it('lands on solid glass for every letter, at the underside of the letter', () => {
    outlines.forEach((outline, i) => {
      const port = footPort(outline);
      const letter = tanks.letters[i]!.char;
      // Just above the port is inside the letter; just below it is not.
      expect(insideOutline(outline, port.x, port.y + 0.05), letter).toBe(true);
      expect(insideOutline(outline, port.x, port.y - 0.05), letter).toBe(false);
      // The whole collar fits on the foot.
      expect(insideOutline(outline, port.x - 0.2, port.y + 0.15), letter).toBe(true);
      expect(insideOutline(outline, port.x + 0.2, port.y + 0.15), letter).toBe(true);
    });
  });

  it('is at the very bottom of flat-bottomed letters', () => {
    for (const char of ['L', 'E', 'M', 'I']) {
      const i = letterAt(char);
      expect(footPort(outlines[i]!).y, char).toBeCloseTo(outlines[i]!.minY, 1);
    }
  });

  it('is in the middle of a round letter, and on a leg for letters with a gap underneath', () => {
    const o = outlines[letterAt('O')]!;
    expect(Math.abs(footPort(o).x - (o.minX + o.maxX) / 2)).toBeLessThan(0.1);
    // The gap in the middle of an A, then the foot beside it.
    const a = outlines[letterAt('A')]!;
    const middle = (a.minX + a.maxX) / 2;
    expect(insideOutline(a, middle, a.minY + 0.3)).toBe(false);
    expect(Math.abs(footPort(a).x - middle)).toBeGreaterThan(0.3);
  });
});

/** The smallest distance between the centre lines of two tubes. */
function gapBetween(a: Vector3[], b: Vector3[]) {
  let best = Infinity;
  for (const p of a) for (const q of b) best = Math.min(best, p.distanceTo(q));
  return best;
}

describe('planPipes', () => {
  const plan = planPipes(feet);

  it('starts every tube on the manifold, evenly spaced, and ends it under its letter', () => {
    expect(plan.routes).toHaveLength(feet.length);
    plan.routes.forEach((route, i) => {
      const start = route[0]!;
      const end = route[route.length - 1]!;
      expect(start.y).toBe(plan.manifoldY);
      expect(start.x).toBeCloseTo((i - (feet.length - 1) / 2) * PORT_SPACING, 6);
      expect(end.x).toBeCloseTo(feet[i]!.x, 6);
      expect(end.y).toBeCloseTo(feet[i]!.y - TUBE_TUCK, 6);
    });
    expect(plan.manifoldWidth).toBeCloseTo((feet.length - 1) * PORT_SPACING, 6);
  });

  it('keeps the manifold well below the word', () => {
    expect(plan.manifoldY).toBeLessThan(Math.min(...feet.map((f) => f.y)) - 2);
  });

  it('runs the outer tubes lowest and the inner ones highest', () => {
    // The third point of a tube is where it turns sideways: its own height.
    const level = (i: number) => plan.routes[i]![2]!.y;
    const middle = (feet.length - 1) / 2;
    for (let i = 0; i < middle - 1; i += 1) {
      // Left half: each step towards the middle is higher by one level.
      expect(level(i + 1) - level(i)).toBeCloseTo(LEVEL_SPACING, 6);
      // Right half is the mirror image.
      const j = feet.length - 1 - i;
      expect(level(j - 1) - level(j)).toBeCloseTo(LEVEL_SPACING, 6);
    }
  });

  it('never lets two tubes touch: nested routes on the real letters', () => {
    const lines = plan.routes.map((route) => curveThrough(route).getSpacedPoints(160));
    for (let a = 0; a < lines.length; a += 1) {
      for (let b = a + 1; b < lines.length; b += 1) {
        expect(gapBetween(lines[a]!, lines[b]!), `tubes ${a} and ${b}`).toBeGreaterThan(
          2 * TUBE_RADIUS,
        );
      }
    }
  });

  it('also keeps tubes apart for other word lengths (even and odd)', () => {
    for (const count of [2, 3, 7, 8, 13, 14]) {
      const targets = Array.from({ length: count }, (_, i) => ({
        x: (i - (count - 1) / 2) * 3.1 + (i % 3) * 0.2,
        y: -1.5,
      }));
      const { routes } = planPipes(targets);
      const lines = routes.map((route) => curveThrough(route).getSpacedPoints(160));
      for (let a = 0; a < lines.length; a += 1) {
        for (let b = a + 1; b < lines.length; b += 1) {
          expect(gapBetween(lines[a]!, lines[b]!), `${count}: ${a}/${b}`).toBeGreaterThan(
            2 * TUBE_RADIUS,
          );
        }
      }
    }
  });

  it('does nothing for an empty word', () => {
    expect(planPipes([]).routes).toEqual([]);
  });
});
