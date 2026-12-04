import { describe, expect, it } from 'vitest';
import { LOGO_HALF, PART, createFishGeometry } from './fish-geometry';
import { BODY_HALF, BODY_SHIFT, lengthFor, roomFor } from './fish-size';

describe('createFishGeometry', () => {
  const geometry = createFishGeometry();
  const position = geometry.getAttribute('position');
  const uv = geometry.getAttribute('uv');
  const part = geometry.getAttribute('aPart');
  const verticesOf = (kind: number) =>
    [...Array(position.count).keys()].filter((i) => part.getX(i) === kind);

  it('is flat: it faces the viewer, so a logo is never seen edge-on', () => {
    for (let i = 0; i < position.count; i += 1) expect(position.getZ(i)).toBe(0);
  });

  it('carries the logo on a square centred on the swimmer, using a whole cell of the picture', () => {
    const logo = verticesOf(PART.logo);
    expect(logo).toHaveLength(6);
    for (const i of logo) {
      expect(Math.abs(position.getX(i))).toBeCloseTo(LOGO_HALF, 5);
      expect(Math.abs(position.getY(i))).toBeCloseTo(LOGO_HALF, 5);
      // The picture is the right way round: left of the square shows the left of the cell.
      expect(uv.getX(i)).toBe(position.getX(i) < 0 ? 0 : 1);
      expect(uv.getY(i)).toBe(position.getY(i) < 0 ? 0 : 1);
    }
  });

  it('has a forked tail trailing behind, with a dark edge a little bigger than itself', () => {
    const reach = (kind: number) => Math.min(...verticesOf(kind).map((i) => position.getX(i)));
    expect(reach(PART.tail)).toBeLessThan(-0.8);
    expect(reach(PART.tailEdge)).toBeLessThan(reach(PART.tail));
    for (const i of verticesOf(PART.tail)) expect(position.getX(i)).toBeLessThan(0);
  });

  it('keeps nose and tail within the room a swimmer is given, so neither pokes out of the glass', () => {
    // The tail's furthest point and the logo's front edge, once shifted forward, are level.
    const tailTip = Math.min(...verticesOf(PART.tail).map((i) => position.getX(i))) + BODY_SHIFT;
    expect(-tailTip).toBeCloseTo(BODY_HALF, 5);
    expect(0.5 + BODY_SHIFT).toBeCloseTo(BODY_HALF, 5);
    for (const size of [1, 1.25, 2]) {
      expect(roomFor(size)).toBeGreaterThanOrEqual(lengthFor(size) * BODY_HALF);
    }
  });

  it('draws the tail behind the logo within one swimmer', () => {
    const order = [...Array(position.count).keys()].map((i) => part.getX(i));
    expect(order.indexOf(PART.tailEdge)).toBeLessThan(order.indexOf(PART.tail));
    expect(order.indexOf(PART.tail)).toBeLessThan(order.indexOf(PART.logo));
  });
});
