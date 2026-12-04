import { Vector3, type BufferAttribute, type CatmullRomCurve3, type TubeGeometry } from 'three';
import { HALF_HEIGHT } from './fish-size';
import { TUBE_RADIUS } from './pipes';

/**
 * The pipes stretching round the fish that swim through them: a fish keeps its full size, and the
 * glass bulges where it is and settles back behind it.
 *
 * `hop.ts` says where the bulges are, `purifier.ts` owns the glass. This file is only the shape of a
 * bulge and the moving of a tube's points, so it can be tested without drawing anything.
 */

export interface Bulge {
  /** Which pipe (the index of its letter). */
  pipe: number;
  /** The middle of the fish's logo, as a distance along that pipe's curve from the manifold. */
  at: number;
  /** The width of the fish's logo, in scene units. */
  length: number;
}

/** Room between the fish and the glass at the widest part of a bulge. */
export const SWELL_ROOM = 0.03;
/** The bulge is at its widest this far either side of its middle, in logo widths... */
const FLAT = 0.35;
/** ...and narrows back to the plain tube over this much further. */
const TAPER = 0.72;

/** How wide (radius) the glass gets round a fish with a logo this wide. */
export const swollenRadius = (length: number) =>
  Math.max(TUBE_RADIUS, length * HALF_HEIGHT + SWELL_ROOM);

/** How far either side of its middle a bulge reaches. */
export const bulgeReach = (length: number) => length * (FLAT + TAPER);

/** 1 where a bulge is at its widest, easing to 0 where the tube is its usual width. */
function shape(distance: number, length: number): number {
  const t = Math.min(Math.max((Math.abs(distance) - length * FLAT) / (length * TAPER), 0), 1);
  return 1 - t * t * (3 - 2 * t);
}

/**
 * The radius a fitting or a ring of glass needs at `at` along a pipe: `rest` (its own radius) where
 * there is no fish, up to the fish's width plus `room` where there is one. `span` is how far the
 * thing reaches either side of `at`.
 */
export function radiusAt(
  bulges: readonly Bulge[],
  at: number,
  rest: number = TUBE_RADIUS,
  room = 0,
  span = 0,
): number {
  let radius = rest;
  for (const bulge of bulges) {
    const full = swollenRadius(bulge.length) + room;
    if (full <= rest) continue;
    const distance = Math.max(Math.abs(bulge.at - at) - span, 0);
    radius = Math.max(radius, rest + (full - rest) * shape(distance, bulge.length));
  }
  return radius;
}

/** How far along the pipe to look either side of a ring to find which way the glass slopes. */
const SLOPE_STEP = 0.02;

/**
 * Moves the points of one glass tube. The tube must have been made from `curve` with `segments`
 * pieces along it; its rings are then evenly spaced along the curve's length.
 */
export function createSwellingTube(
  geometry: TubeGeometry,
  curve: CatmullRomCurve3,
  segments: number,
) {
  const position = geometry.getAttribute('position') as BufferAttribute;
  const normal = geometry.getAttribute('normal') as BufferAttribute;
  const restPosition = Float32Array.from(position.array);
  const restNormal = Float32Array.from(normal.array);
  const ringSize = position.count / (segments + 1);
  const length = curve.getLength();
  const tangents = Array.from({ length: segments + 1 }, (_, i) => curve.getTangentAt(i / segments));
  const out = new Vector3();
  const lean = new Vector3();
  let swollen = false;

  return {
    /** Reshape the tube round these bulges (all in this pipe). With none, it goes back to rest. */
    apply(bulges: readonly Bulge[]) {
      if (!bulges.length && !swollen) return;
      swollen = bulges.length > 0;
      for (let ring = 0; ring <= segments; ring += 1) {
        const at = (ring / segments) * length;
        const extra = radiusAt(bulges, at) - TUBE_RADIUS;
        const slope =
          (radiusAt(bulges, at + SLOPE_STEP) - radiusAt(bulges, at - SLOPE_STEP)) /
          (2 * SLOPE_STEP);
        for (let side = 0; side < ringSize; side += 1) {
          const i = ring * ringSize + side;
          out.fromArray(restNormal, i * 3);
          position.setXYZ(
            i,
            restPosition[i * 3]! + out.x * extra,
            restPosition[i * 3 + 1]! + out.y * extra,
            restPosition[i * 3 + 2]! + out.z * extra,
          );
          // Lean the surface's facing with the slope, so the light falls on the bulge properly.
          out.addScaledVector(lean.copy(tangents[ring]!), -slope).normalize();
          normal.setXYZ(i, out.x, out.y, out.z);
        }
      }
      position.needsUpdate = true;
      normal.needsUpdate = true;
    },
  };
}
