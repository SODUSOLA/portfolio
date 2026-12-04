import { TubeGeometry, Vector3, type BufferAttribute } from 'three';
import { describe, expect, it } from 'vitest';
import { TUBE_RADIUS, curveThrough } from './pipes';
import { bulgeReach, createSwellingTube, radiusAt, swollenRadius, type Bulge } from './swell';

const FISH = 0.62;
const SEGMENTS = 80;
const SIDES = 8;

function tube() {
  const curve = curveThrough([new Vector3(0, 0, 0), new Vector3(0, 4, 0), new Vector3(0, 8, 0)]);
  const geometry = new TubeGeometry(curve, SEGMENTS, TUBE_RADIUS, SIDES, false);
  const swelling = createSwellingTube(geometry, curve, SEGMENTS);
  const position = geometry.getAttribute('position') as BufferAttribute;
  const normal = geometry.getAttribute('normal') as BufferAttribute;
  /** How wide ring `i` is, from the middle of the (straight, upright) tube. */
  const widthOf = (i: number) =>
    Math.hypot(position.getX(i * (SIDES + 1)), position.getZ(i * (SIDES + 1)));
  return { swelling, position, normal, widthOf };
}

const bulge = (at: number): Bulge => ({ pipe: 0, at, length: FISH });

describe('radiusAt', () => {
  it('is wide enough for the whole fish at its middle, and the plain tube away from it', () => {
    expect(radiusAt([bulge(4)], 4)).toBeCloseTo(swollenRadius(FISH), 9);
    expect(swollenRadius(FISH)).toBeGreaterThan(FISH / 2); // half the logo, and some room
    expect(radiusAt([bulge(4)], 4 + bulgeReach(FISH))).toBeCloseTo(TUBE_RADIUS, 9);
    expect(radiusAt([], 4)).toBe(TUBE_RADIUS);
  });

  it('narrows smoothly either side', () => {
    let last = radiusAt([bulge(4)], 4);
    for (let d = 0.02; d <= bulgeReach(FISH); d += 0.02) {
      const here = radiusAt([bulge(4)], 4 + d);
      expect(here).toBeLessThanOrEqual(last + 1e-9);
      expect(last - here).toBeLessThan(0.03);
      expect(radiusAt([bulge(4)], 4 - d)).toBeCloseTo(here, 9);
      last = here;
    }
  });

  it('takes the wider of two bulges that meet, not their sum', () => {
    expect(radiusAt([bulge(4), bulge(4.1)], 4)).toBeCloseTo(swollenRadius(FISH), 9);
  });

  it('stretches a fitting as soon as any part of it is under a bulge', () => {
    const beside = bulge(4 + bulgeReach(FISH) + 0.1);
    expect(radiusAt([beside], 4, 0.26, 0.04)).toBe(0.26);
    expect(radiusAt([beside], 4, 0.26, 0.04, 0.25)).toBeGreaterThan(0.26);
  });
});

describe('createSwellingTube', () => {
  it('bulges the glass where the fish is, and nowhere else', () => {
    const { swelling, widthOf } = tube();
    swelling.apply([bulge(4)]);
    expect(widthOf(SEGMENTS / 2)).toBeCloseTo(swollenRadius(FISH), 4);
    expect(widthOf(0)).toBeCloseTo(TUBE_RADIUS, 4);
    expect(widthOf(SEGMENTS)).toBeCloseTo(TUBE_RADIUS, 4);
  });

  it('moves the bulge with the fish and leaves the glass as it was behind it', () => {
    const { swelling, widthOf, position, normal } = tube();
    const rest = Array.from(position.array);
    const facing = Array.from(normal.array);
    swelling.apply([bulge(2)]);
    swelling.apply([bulge(6)]);
    expect(widthOf(SEGMENTS / 4)).toBeCloseTo(TUBE_RADIUS, 4);
    expect(widthOf((SEGMENTS * 3) / 4)).toBeCloseTo(swollenRadius(FISH), 4);
    swelling.apply([]);
    expect(Array.from(position.array)).toEqual(rest);
    Array.from(normal.array).forEach((n, i) => expect(n).toBeCloseTo(facing[i]!, 5));
  });

  it('turns the surface to face with the slope, still one unit long', () => {
    const { swelling, normal } = tube();
    swelling.apply([bulge(4)]);
    // Just above the wide part the glass narrows going up, so it faces a little upwards.
    const ring = Math.round(((4 + FISH * 0.7) / 8) * SEGMENTS);
    const n = new Vector3().fromBufferAttribute(normal, ring * (SIDES + 1));
    expect(n.y).toBeGreaterThan(0.2);
    expect(n.length()).toBeCloseTo(1, 5);
  });

  it('only sends the points to the graphics card again when something changed', () => {
    const { swelling, position } = tube();
    const before = position.version;
    swelling.apply([]);
    expect(position.version).toBe(before);
    swelling.apply([bulge(4)]);
    swelling.apply([]);
    swelling.apply([]);
    expect(position.version).toBe(before + 2);
  });
});
