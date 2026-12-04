import { BufferGeometry, Float32BufferAttribute } from 'three';
import { TAIL_REACH } from './fish-size';
import { CELL, INNER } from './logos';

/**
 * The shape of one swimmer (Amendment 4, step 9b): a flat square that carries the skill's logo,
 * and a forked tail behind it. It faces the viewer at all times, so a logo is never seen edge-on
 * or in mirror image; `fish.ts` moves the tail to the other side when the swimmer turns.
 *
 * The logo is 1 unit across, centred on (0, 0), and the tail trails towards -x (`fish.ts` shifts
 * both forward so the whole swimmer is centred on where it is). Each vertex says which part it
 * belongs to (`aPart`): the tail's dark edge, the tail itself or the logo.
 */

export const PART = { logo: 0, tail: 1, tailEdge: 2 } as const;

/** The square is a whole atlas cell, a little bigger than the logo drawn in it. */
export const LOGO_HALF = CELL / INNER / 2;

/** The tail: where it joins, the two tips, and the notch between them. */
const TAIL = {
  join: [-0.44, 0],
  top: [-TAIL_REACH, 0.3],
  notch: [-0.72, 0],
  bottom: [-TAIL_REACH, -0.3],
} as const;
/** How much bigger the dark edge is than the tail it wraps. */
const EDGE_GROW = 1.28;
const EDGE_CENTRE = -0.66;

export function createFishGeometry(): BufferGeometry {
  const positions: number[] = [];
  const uvs: number[] = [];
  const parts: number[] = [];

  const vertex = (x: number, y: number, part: number, u = 0, v = 0) => {
    positions.push(x, y, 0);
    uvs.push(u, v);
    parts.push(part);
  };

  // Drawn back to front within one swimmer: the tail's edge, the tail, then the logo over them.
  for (const part of [PART.tailEdge, PART.tail]) {
    const grow = part === PART.tailEdge ? EDGE_GROW : 1;
    const point = ([x, y]: readonly [number, number]) =>
      vertex(EDGE_CENTRE + (x - EDGE_CENTRE) * grow, y * grow, part);
    for (const triangle of [
      [TAIL.join, TAIL.top, TAIL.notch],
      [TAIL.join, TAIL.notch, TAIL.bottom],
    ]) {
      triangle.forEach(point);
    }
  }
  const h = LOGO_HALF;
  for (const [x, y] of [
    [-1, -1],
    [1, -1],
    [1, 1],
    [-1, -1],
    [1, 1],
    [-1, 1],
  ] as const) {
    vertex(x * h, y * h, PART.logo, (x + 1) / 2, (y + 1) / 2);
  }

  const geometry = new BufferGeometry();
  geometry.setAttribute('position', new Float32BufferAttribute(positions, 3));
  geometry.setAttribute('uv', new Float32BufferAttribute(uvs, 2));
  geometry.setAttribute('aPart', new Float32BufferAttribute(parts, 1));
  geometry.computeBoundingBox();
  return geometry;
}
