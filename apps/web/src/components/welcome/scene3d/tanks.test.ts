import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { FontLoader } from 'three/addons/loaders/FontLoader.js';
import { describe, expect, it, vi } from 'vitest';
import { FILL_SECONDS } from './water';
import type { Mesh, ShaderMaterial } from 'three';
import {
  LETTER_GAP,
  LETTER_SIZE,
  REVEAL_SECONDS,
  boxToWorld,
  createGlassMaterial,
  createTanks,
  fallbackBox,
  fitScale,
  glassQualityFor,
} from './tanks';

const font = new FontLoader().parse(
  JSON.parse(
    readFileSync(
      join(__dirname, '../../../../public/fonts/anton-tall-letters.typeface.json'),
      'utf8',
    ),
  ),
);
const NAME = ['Oluwasemilore', 'Odusola'];

const make = (
  options: {
    lines?: string[];
    quality?: 'high' | 'low';
    colours?: { top: string; bottom: string; surface: string };
  } = {},
) => createTanks({ font, lines: NAME, quality: 'high', ...options });

/** Left and right edge of a letter, in the name's own units (before it is scaled to fit). */
function extent(mesh: Mesh) {
  const box =
    mesh.geometry.boundingBox ?? (mesh.geometry.computeBoundingBox(), mesh.geometry.boundingBox!);
  return { left: mesh.position.x + box.min.x, right: mesh.position.x + box.max.x };
}

describe('glassQualityFor', () => {
  it('gives desktops the real glass and tablets the plain one', () => {
    expect(glassQualityFor(1440)).toBe('high');
    expect(glassQualityFor(1024)).toBe('high');
    expect(glassQualityFor(1023)).toBe('low');
    expect(glassQualityFor(768)).toBe('low');
  });
});

describe('createGlassMaterial', () => {
  it('is refracting glass on desktops: transmission, ior about 1.4, smooth', () => {
    const glass = createGlassMaterial('high');
    expect(glass.transmission).toBe(1);
    expect(glass.ior).toBeCloseTo(1.4, 5);
    expect(glass.roughness).toBeLessThan(0.1);
  });

  it('is plain see-through glass on tablets: no transmission pass', () => {
    const glass = createGlassMaterial('low');
    expect(glass.transmission).toBe(0);
    expect(glass.transparent).toBe(true);
  });

  it('starts invisible, ready to fade in', () => {
    expect(createGlassMaterial('high').opacity).toBe(0);
    expect(createGlassMaterial('low').opacity).toBe(0);
  });
});

describe('boxToWorld', () => {
  const canvas = { width: 1000, height: 500 };
  const visible = { width: 40, height: 20 }; // 0.04 units per pixel

  it('turns a box on the canvas into a box in the scene, y pointing up', () => {
    // A box in the exact middle stays in the middle.
    expect(boxToWorld({ left: 400, top: 200, width: 200, height: 100 }, canvas, visible)).toEqual({
      cx: 0,
      cy: 0,
      width: 8,
      height: 4,
    });
    // Up and to the left of the middle: negative x, positive y.
    const corner = boxToWorld({ left: 0, top: 0, width: 100, height: 50 }, canvas, visible);
    expect(corner.cx).toBeCloseTo(-18, 5);
    expect(corner.cy).toBeCloseTo(9, 5);
  });

  it('survives a canvas that has no size yet', () => {
    const box = boxToWorld(
      { left: 0, top: 0, width: 10, height: 10 },
      { width: 0, height: 0 },
      visible,
    );
    expect(Number.isFinite(box.cx)).toBe(true);
  });
});

describe('fallbackBox and fitScale', () => {
  it('falls back to most of the width and two-fifths of the height, in the middle', () => {
    expect(fallbackBox({ width: 50, height: 30 })).toEqual({ cx: 0, cy: 0, width: 40, height: 12 });
  });

  it('is the biggest scale that still fits: limited by whichever side is tighter', () => {
    const box = { cx: 0, cy: 0, width: 20, height: 10 };
    expect(fitScale({ width: 40, height: 5 }, box)).toBe(0.5); // too wide
    expect(fitScale({ width: 10, height: 20 }, box)).toBe(0.5); // too tall
  });
});

describe('createTanks', () => {
  it('makes one tank per letter, none for spaces', () => {
    const tanks = make();
    expect(tanks.letters).toHaveLength('OluwasemiloreOdusola'.length);
    expect(tanks.letters.map((tank) => tank.char).join('')).toBe('OluwasemiloreOdusola');
    expect(tanks.letters.filter((tank) => tank.line === 0)).toHaveLength(13);
    expect(tanks.letters.filter((tank) => tank.line === 1)).toHaveLength(7);

    const spaced = make({ lines: ['A B'] });
    expect(spaced.letters.map((tank) => tank.char)).toEqual(['A', 'B']);
    // ...and the space still leaves a gap between them.
    const [a, b] = spaced.letters.map((tank) => extent(tank.mesh));
    expect(b!.left - a!.right).toBeGreaterThan(LETTER_GAP);
  });

  it('keeps each tank apart from its neighbours, so every letter is its own tank', () => {
    const tanks = make();
    for (const line of [0, 1]) {
      const row = tanks.letters
        .filter((tank) => tank.line === line)
        .map((tank) => extent(tank.mesh));
      for (let i = 1; i < row.length; i += 1) {
        expect(row[i]!.left).toBeGreaterThan(row[i - 1]!.right);
      }
    }
  });

  it('centres each line on its own, so the short line sits under the middle of the long one', () => {
    const tanks = make();
    for (const line of [0, 1]) {
      const row = tanks.letters
        .filter((tank) => tank.line === line)
        .map((tank) => extent(tank.mesh));
      const middle =
        (Math.min(...row.map((e) => e.left)) + Math.max(...row.map((e) => e.right))) / 2;
      expect(Math.abs(middle)).toBeLessThan(0.01);
    }
  });

  it('puts the second line below the first, with clear space between them', () => {
    const tanks = make();
    const bottomOf = (line: number) =>
      Math.min(
        ...tanks.letters
          .filter((tank) => tank.line === line)
          .map((tank) => tank.mesh.position.y + tank.mesh.geometry.boundingBox!.min.y),
      );
    const topOf = (line: number) =>
      Math.max(
        ...tanks.letters
          .filter((tank) => tank.line === line)
          .map((tank) => tank.mesh.position.y + tank.mesh.geometry.boundingBox!.max.y),
      );
    expect(topOf(1)).toBeLessThan(bottomOf(0));
  });

  it('is centred on the origin, and reports its size', () => {
    const tanks = make();
    const all = tanks.letters.map((tank) => extent(tank.mesh));
    const left = Math.min(...all.map((e) => e.left));
    const right = Math.max(...all.map((e) => e.right));
    expect(Math.abs(left + right)).toBeLessThan(0.01);
    expect(tanks.block.width).toBeCloseTo(right - left, 3);
    // The name is built at a fixed size: a line of 13 letters is several times the font size wide.
    expect(tanks.block.width).toBeGreaterThan(LETTER_SIZE * 5);
    expect(tanks.block.height).toBeGreaterThan(LETTER_SIZE);
  });

  it("keeps every letter's flat outline, with holes, for keeping fish inside later", () => {
    const tanks = make();
    const o = tanks.letters.find((tank) => tank.char === 'O')!;
    expect(o.shapes).toHaveLength(1);
    expect(o.shapes[0]!.holes).toHaveLength(1); // the inside of the O
    const l = tanks.letters.find((tank) => tank.char === 'l')!;
    expect(l.shapes[0]!.holes).toHaveLength(0);
  });

  it('gives each tank an outline, and they all share one glass material', () => {
    const tanks = make();
    for (const tank of tanks.letters) {
      expect(tank.mesh.material).toBe(tanks.material);
      expect(tank.mesh.children.filter((child) => child.type === 'LineSegments')).toHaveLength(1);
    }
  });

  it('puts a body of water inside every tank, each filled to a slightly different level', () => {
    const tanks = make();
    for (const tank of tanks.letters) {
      expect(tank.mesh.children).toContain(tank.water.front);
      expect(tank.mesh.children).toContain(tank.water.back);
    }
    const fills = tanks.letters.map((tank) => tank.water.fill);
    expect(new Set(fills.map((f) => f.toFixed(4))).size).toBeGreaterThan(15);
    expect(Math.min(...fills)).toBeGreaterThan(0.7);
    expect(Math.max(...fills)).toBeLessThan(0.85);
  });

  it('makes the water in the tank colours it is given', () => {
    const tanks = make({ colours: { top: '#ff0000', bottom: '#00ff00', surface: '#0000ff' } });
    const material = tanks.letters[0]!.water.front.material as ShaderMaterial;
    expect(material.uniforms.uTop!.value.toArray()).toEqual([1, 0, 0]);
    expect(material.uniforms.uBottom!.value.toArray()).toEqual([0, 1, 0]);
  });

  it('gives tablets the same water as desktops: it is cheap, only the glass differs', () => {
    const low = make({ quality: 'low' });
    expect(low.letters.every((tank) => tank.water.front.parent === tank.mesh)).toBe(true);
    expect(low.letters).toHaveLength(20);
  });

  it('uses simpler shapes on tablets', () => {
    const high = make({ quality: 'high' });
    const low = make({ quality: 'low' });
    const count = (tanks: ReturnType<typeof make>) =>
      tanks.letters.reduce(
        (sum, tank) => sum + tank.mesh.geometry.getAttribute('position').count,
        0,
      );
    expect(count(low)).toBeLessThan(count(high));
    expect(low.material.transmission).toBe(0);
  });

  it('skips letters the font does not have, instead of crashing', () => {
    const tanks = make({ lines: ['A7B'] });
    expect(tanks.letters.map((tank) => tank.char)).toEqual(['A', 'B']);
  });

  it('copes with a name that has no letters at all', () => {
    const tanks = make({ lines: [] });
    expect(tanks.letters).toHaveLength(0);
    expect(tanks.block).toEqual({ width: 1, height: 1 });
    tanks.layout({ cx: 0, cy: 0, width: 10, height: 10 });
    expect(Number.isFinite(tanks.group.scale.x)).toBe(true);
  });

  it('has a light for glints', () => {
    expect(make().group.children.some((child) => (child as { isLight?: boolean }).isLight)).toBe(
      true,
    );
  });
});

describe('layout', () => {
  it('scales the whole name to fit the box and puts it there', () => {
    const tanks = make();
    const box = { cx: 3, cy: -2, width: 20, height: 12 };
    tanks.layout(box);
    expect(tanks.group.position.x).toBe(3);
    expect(tanks.group.position.y).toBe(-2);
    const scale = tanks.group.scale.x;
    expect(tanks.group.scale.y).toBe(scale);
    expect(tanks.group.scale.z).toBe(scale); // never squashed
    // It fits, and touches the box on one side.
    expect(tanks.block.width * scale).toBeLessThanOrEqual(box.width + 1e-9);
    expect(tanks.block.height * scale).toBeLessThanOrEqual(box.height + 1e-9);
    const touches =
      Math.abs(tanks.block.width * scale - box.width) < 1e-6 ||
      Math.abs(tanks.block.height * scale - box.height) < 1e-6;
    expect(touches).toBe(true);
  });

  it('follows the box when the screen changes shape, without rebuilding anything', () => {
    const tanks = make();
    const letters = [...tanks.letters];
    tanks.layout({ cx: 0, cy: 0, width: 30, height: 20 });
    const wide = tanks.group.scale.x;
    tanks.layout({ cx: 0, cy: 0, width: 10, height: 20 });
    expect(tanks.group.scale.x).toBeLessThan(wide);
    expect(tanks.letters.every((tank, i) => tank === letters[i])).toBe(true);
  });
});

describe('update', () => {
  it('fades the glass and its outline in over the reveal time, from the first frame', () => {
    const tanks = make();
    tanks.update(50); // the clock was already at 50s when the letters arrived
    expect(tanks.material.opacity).toBe(0);
    expect(tanks.edgeMaterial.opacity).toBe(0);
    tanks.update(50 + REVEAL_SECONDS / 2);
    expect(tanks.material.opacity).toBeGreaterThan(0);
    expect(tanks.material.opacity).toBeLessThan(1);
    tanks.update(50 + REVEAL_SECONDS);
    expect(tanks.material.opacity).toBe(1);
    expect(tanks.edgeMaterial.opacity).toBeGreaterThan(0.5);
  });

  it('fills the tanks from empty to their levels, one after another', () => {
    const tanks = make();
    tanks.update(10);
    expect(tanks.letters.every((tank) => tank.water.level < tank.water.minY)).toBe(true);

    tanks.update(10.3);
    const early = tanks.letters.map((tank) => tank.water.level - tank.water.minY);
    expect(early[0]!).toBeGreaterThan(early[19]!); // the first letter is ahead of the last

    tanks.update(10 + FILL_SECONDS + 1);
    for (const tank of tanks.letters) {
      const full = tank.water.minY + tank.water.fill * (tank.water.maxY - tank.water.minY);
      expect(tank.water.level).toBeCloseTo(full, 5);
    }
  });

  it('does not write depth, on either glass, so the fish drawn after it are not hidden by it', () => {
    expect(createGlassMaterial('high').depthWrite).toBe(false);
    expect(createGlassMaterial('low').depthWrite).toBe(false);
  });

  it('ends at a see-through strength on tablets', () => {
    const tanks = make({ quality: 'low' });
    tanks.update(0);
    tanks.update(REVEAL_SECONDS * 2);
    expect(tanks.material.opacity).toBeLessThan(1);
    expect(tanks.material.opacity).toBeGreaterThan(0);
  });

  it('can swap to the plain glass part way, keeping how far it had faded in', () => {
    const tanks = make({ quality: 'high' });
    tanks.update(0);
    tanks.update(REVEAL_SECONDS / 2);
    const rich = tanks.material;
    const freed = vi.spyOn(rich, 'dispose');
    const reveal = rich.opacity;
    tanks.simplify();
    expect(freed).toHaveBeenCalled();
    expect(tanks.material).not.toBe(rich);
    expect(tanks.material.transmission).toBe(0);
    expect(tanks.letters.every((tank) => tank.mesh.material === tanks.material)).toBe(true);
    const plain = createTanks({ font, lines: ['A'], quality: 'low' });
    plain.update(0);
    plain.update(REVEAL_SECONDS * 2);
    expect(tanks.material.opacity).toBeCloseTo(reveal * plain.material.opacity, 5);
    tanks.update(REVEAL_SECONDS * 2);
    expect(tanks.material.opacity).toBeCloseTo(plain.material.opacity, 5);
    // Asking again, or asking a tablet, changes nothing.
    const now = tanks.material;
    tanks.simplify();
    expect(tanks.material).toBe(now);
  });

  it('keeps the letters standing still: nothing bobs or turns', () => {
    const tanks = make();
    const where = () =>
      tanks.letters.map((tank) => [
        ...tank.mesh.position.toArray(),
        tank.mesh.rotation.x,
        tank.mesh.rotation.y,
        tank.mesh.rotation.z,
      ]);
    const before = where();
    tanks.update(0);
    tanks.update(2.5);
    tanks.update(9);
    expect(where()).toEqual(before);
  });
});
