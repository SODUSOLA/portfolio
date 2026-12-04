import { CatmullRomCurve3, Vector3 } from 'three';
import { insideOutline, type Outline } from './containment';

/**
 * Where the pipes go (Amendment 4, module 7): one tube from the purifier's manifold up to the foot
 * of every letter. This file only decides the paths, in plain numbers and curves, so it can be
 * tested without drawing anything. `purifier.ts` builds the machine and the glass around them.
 *
 * Module 8 (letters hopping) reuses the same curves as the fish's travel paths, so they are part
 * of what `createPurifier` hands back.
 *
 * All positions are in the tanks' group space (the middle of the word is 0, 0).
 */

/** The tubes' radius. */
export const TUBE_RADIUS = 0.1;
/** Gap between neighbouring tubes where they leave the manifold. */
export const PORT_SPACING = 0.8;
/** Gap between the horizontal runs of neighbouring tubes. */
export const LEVEL_SPACING = 0.42;
/** How tightly a tube turns. */
const CORNER = 0.5;
/** Room between the bottom of the word and the highest horizontal run (a corner, plus a margin). */
const ROOM_UNDER_WORD = 1.2;
/** Room between the lowest horizontal run and the manifold. */
const ROOM_ABOVE_MANIFOLD = 0.9;
/** The tube ends this far below the foot, tucked into the collar that rides on the letter. */
export const TUBE_TUCK = 0.2;

export interface Point2 {
  x: number;
  y: number;
}

// ---------- where a tube meets its letter ----------

/** How far above the very bottom of the letter to look for the foot (two heights, for slanted legs). */
const FOOT_PROBES = [0.12, 0.3];
/** How wide the foot has to be (each side of the tube) for the collar to sit on it. */
const FOOT_HALF_WIDTH = 0.22;
const FOOT_STEP = 0.05;

/**
 * The spot on the underside of the letter where its tube arrives, in the letter's own space: the
 * lowest point of the foot that is nearest to the letter's middle. Letters such as A, M and W have
 * a gap in the middle, so their tube goes to the nearest foot instead.
 */
export function footPort(outline: Outline): Point2 {
  const probe = outline.minY + FOOT_PROBES[FOOT_PROBES.length - 1]!;
  const solid = (x: number) =>
    FOOT_PROBES.every((height) => {
      const y = outline.minY + height;
      return (
        insideOutline(outline, x, y) &&
        insideOutline(outline, x - FOOT_HALF_WIDTH, y) &&
        insideOutline(outline, x + FOOT_HALF_WIDTH, y)
      );
    });

  const middle = (outline.minX + outline.maxX) / 2;
  const reach = (outline.maxX - outline.minX) / 2;
  let x = middle;
  for (let offset = 0; offset <= reach; offset += FOOT_STEP) {
    if (solid(middle + offset)) {
      x = middle + offset;
      break;
    }
    if (solid(middle - offset)) {
      x = middle - offset;
      break;
    }
  }
  // Walk down from the probe to the underside of the letter at that x.
  let y = probe;
  while (y > outline.minY - 0.5 && insideOutline(outline, x, y - 0.02)) y -= 0.02;
  return { x, y };
}

// ---------- the routes ----------

export interface PipePlan {
  /** The top of the manifold, where every tube starts. */
  manifoldY: number;
  /** The tubes are spread across this width on the manifold. */
  manifoldWidth: number;
  /** One route per target, in the order given: points a smooth curve passes through. */
  routes: Vector3[][];
}

/**
 * Routes one tube to each target (a letter's foot in group space), in left-to-right order.
 *
 * Every tube leaves the manifold straight up, runs sideways at its own height, then rises straight
 * into its letter. The outer tubes run lowest and the inner ones highest, so the tubes are nested
 * and never cross.
 */
export function planPipes(targets: readonly Point2[]): PipePlan {
  const count = targets.length;
  const middle = (count - 1) / 2;
  const levels = Math.floor(count / 2) + 1;
  const lowestFoot = Math.min(...targets.map((t) => t.y));
  const highestRun = lowestFoot - ROOM_UNDER_WORD;
  const manifoldY = highestRun - (levels - 1) * LEVEL_SPACING - ROOM_ABOVE_MANIFOLD;

  const routes = targets.map((target, index) => {
    const startX = (index - middle) * PORT_SPACING;
    const endY = target.y - TUBE_TUCK;
    const start = new Vector3(startX, manifoldY, 0);
    const end = new Vector3(target.x, endY, 0);
    const across = target.x - startX;
    if (Math.abs(across) < 0.3) {
      // Nearly underneath already: a gentle lean is enough.
      return [start, new Vector3((startX + target.x) / 2, (manifoldY + endY) / 2, 0), end];
    }
    const direction = Math.sign(across);
    const corner = Math.min(CORNER, Math.abs(across) * 0.4);
    const level = highestRun - Math.round(Math.abs(index - middle)) * LEVEL_SPACING;
    return [
      start,
      new Vector3(startX, level - corner, 0),
      new Vector3(startX + direction * corner, level, 0),
      new Vector3(target.x - direction * corner, level, 0),
      new Vector3(target.x, level + corner, 0),
      end,
    ];
  });
  return { manifoldY, manifoldWidth: (count - 1) * PORT_SPACING, routes };
}

export const curveThrough = (points: Vector3[]) =>
  new CatmullRomCurve3(points, false, 'centripetal');
