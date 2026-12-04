import type { Shape } from 'three';

/**
 * Keeping things inside a letter (Amendment 4, module 5; module 6 reuses it for the boids).
 *
 * A letter's flat outline is one or more closed rings: the outside, plus a ring for each hole (the
 * inside of an "o", the two bowls of a "B"). A point is inside the letter when it is inside an odd
 * number of rings, which is the usual "even-odd" rule. Plain numbers only, so it is easy to test
 * and cheap to call many times a frame.
 */

export interface Point {
  x: number;
  y: number;
}

/** A closed ring of points (the last point joins back to the first). */
export type Ring = readonly Point[];

export interface Outline {
  rings: readonly Ring[];
  /** The box around the whole letter. */
  minX: number;
  maxX: number;
  minY: number;
  maxY: number;
}

/**
 * The outline of a letter, with its middle moved to (0, 0). The glass and the water are centred
 * the same way, so a point here is also a point in the tank's own space.
 */
export function outlineOf(shapes: readonly Shape[], divisions: number, centre: Point): Outline {
  const rings: Point[][] = [];
  for (const shape of shapes) {
    const { shape: outer, holes } = shape.extractPoints(divisions);
    for (const ring of [outer, ...holes]) {
      if (ring.length > 2) rings.push(ring.map((p) => ({ x: p.x - centre.x, y: p.y - centre.y })));
    }
  }
  let minX = Infinity;
  let maxX = -Infinity;
  let minY = Infinity;
  let maxY = -Infinity;
  for (const ring of rings) {
    for (const p of ring) {
      minX = Math.min(minX, p.x);
      maxX = Math.max(maxX, p.x);
      minY = Math.min(minY, p.y);
      maxY = Math.max(maxY, p.y);
    }
  }
  return { rings, minX, maxX, minY, maxY };
}

/** Is the point inside the letter (and not in one of its holes)? */
export function insideOutline(outline: Outline, x: number, y: number): boolean {
  let inside = false;
  for (const ring of outline.rings) {
    for (let i = 0, j = ring.length - 1; i < ring.length; j = i, i += 1) {
      const a = ring[i]!;
      const b = ring[j]!;
      // Does a ray going right from the point cross this edge?
      if (a.y > y !== b.y > y && x < ((b.x - a.x) * (y - a.y)) / (b.y - a.y) + a.x) {
        inside = !inside;
      }
    }
  }
  return inside;
}

/** How far the point is from the nearest edge of the letter, inside or out. */
export function distanceToOutline(outline: Outline, x: number, y: number): number {
  let best = Infinity;
  for (const ring of outline.rings) {
    for (let i = 0, j = ring.length - 1; i < ring.length; j = i, i += 1) {
      const a = ring[j]!;
      const b = ring[i]!;
      const dx = b.x - a.x;
      const dy = b.y - a.y;
      const lengthSquared = dx * dx + dy * dy;
      // How far along the edge the nearest point is (0 at a, 1 at b), kept on the edge.
      const t =
        lengthSquared === 0
          ? 0
          : Math.min(1, Math.max(0, ((x - a.x) * dx + (y - a.y) * dy) / lengthSquared));
      best = Math.min(best, Math.hypot(x - (a.x + t * dx), y - (a.y + t * dy)));
    }
  }
  return best;
}

/**
 * How far from the edges the point is, counted only if it is inside: positive inside the letter,
 * negative outside. This is the "room around me" a fish needs.
 */
export function clearance(outline: Outline, x: number, y: number): number {
  const distance = distanceToOutline(outline, x, y);
  return insideOutline(outline, x, y) ? distance : -distance;
}

/**
 * Which way is "more room": the direction in which `clearance` grows fastest, as a unit vector,
 * found by looking a little to each side. It points away from the nearest wall (and into the
 * letter, if the point is outside it). A flat spot gives (0, 0).
 */
export function clearanceGradient(
  outline: Outline,
  x: number,
  y: number,
  step = 0.02,
): { x: number; y: number } {
  const gx = clearance(outline, x + step, y) - clearance(outline, x - step, y);
  const gy = clearance(outline, x, y + step) - clearance(outline, x, y - step);
  const length = Math.hypot(gx, gy);
  return length < 1e-9 ? { x: 0, y: 0 } : { x: gx / length, y: gy / length };
}
