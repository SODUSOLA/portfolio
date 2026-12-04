import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { FontLoader } from 'three/addons/loaders/FontLoader.js';
import { BackSide, FrontSide, ShapeGeometry, type ShaderMaterial } from 'three';
import { describe, expect, it } from 'vitest';
import {
  DEFAULT_TANK,
  FILL_BASE,
  FILL_SECONDS,
  FILL_STAGGER,
  FILL_VARIATION,
  MAX_WAVE,
  WALL,
  WATER_RENDER_ORDER,
  fillDoneAt,
  createLetterWater,
  fillFor,
  fillProgress,
  readTankColours,
  waveOffset,
} from './water';
import { FISH_RENDER_ORDER } from './fish';

const font = new FontLoader().parse(
  JSON.parse(
    readFileSync(
      join(__dirname, '../../../../public/fonts/anton-tall-letters.typeface.json'),
      'utf8',
    ),
  ),
);

/** A real letter's outline, with the middle of its flat shape (what `tanks.ts` passes in). */
function letter(char: string) {
  const shapes = font.generateShapes(char, 4);
  const geometry = new ShapeGeometry(shapes);
  geometry.computeBoundingBox();
  const box = geometry.boundingBox!;
  return {
    shapes,
    box,
    centre: { x: (box.min.x + box.max.x) / 2, y: (box.min.y + box.max.y) / 2 },
  };
}

const make = (char = 'O', index = 0) => {
  const l = letter(char);
  return {
    ...l,
    water: createLetterWater({
      shapes: l.shapes,
      depth: 1,
      curveSegments: 6,
      centre: l.centre,
      index,
    }),
  };
};

describe('readTankColours', () => {
  it('reads the --tank-* tokens from the page', () => {
    const element = document.createElement('div');
    element.style.setProperty('--tank-top', '#112233');
    element.style.setProperty('--tank-bottom', '#445566');
    element.style.setProperty('--tank-surface', '#778899');
    document.body.append(element);
    expect(readTankColours(element)).toEqual({
      top: '#112233',
      bottom: '#445566',
      surface: '#778899',
    });
    element.remove();
  });

  it('falls back to the defaults for a missing or malformed token', () => {
    const element = document.createElement('div');
    element.style.setProperty('--tank-top', 'green');
    document.body.append(element);
    expect(readTankColours(element)).toEqual(DEFAULT_TANK);
    element.remove();
  });

  it('has defaults that match the tokens in globals.css, so the two cannot drift apart', () => {
    const css = readFileSync(join(__dirname, '../../../app/globals.css'), 'utf8');
    const token = (name: string) =>
      new RegExp(`--tank-${name}:\\s*(#[0-9a-fA-F]{6})`).exec(css)?.[1];
    expect(token('top')).toBe(DEFAULT_TANK.top);
    expect(token('bottom')).toBe(DEFAULT_TANK.bottom);
    expect(token('surface')).toBe(DEFAULT_TANK.surface);
  });
});

describe('fillFor', () => {
  it('fills every tank to about the same level, a few percent either way', () => {
    for (let i = 0; i < 40; i += 1) {
      expect(fillFor(i)).toBeGreaterThanOrEqual(FILL_BASE - FILL_VARIATION - 1e-9);
      expect(fillFor(i)).toBeLessThanOrEqual(FILL_BASE + FILL_VARIATION + 1e-9);
    }
  });

  it('gives neighbouring letters different levels, the same way every time', () => {
    const levels = Array.from({ length: 20 }, (_, i) => fillFor(i));
    expect(new Set(levels.map((l) => l.toFixed(4))).size).toBeGreaterThan(15);
    expect(levels).toEqual(Array.from({ length: 20 }, (_, i) => fillFor(i)));
    expect(fillFor(0)).not.toBe(fillFor(1));
  });
});

describe('fillProgress', () => {
  it('starts empty and ends full', () => {
    expect(fillProgress(0, 0)).toBe(0);
    expect(fillProgress(FILL_SECONDS, 0)).toBe(1);
    expect(fillProgress(100, 5)).toBe(1);
  });

  it('only ever rises, quickly at first and settling at the top', () => {
    let last = 0;
    const steps = Array.from({ length: 13 }, (_, i) => fillProgress((i / 12) * FILL_SECONDS, 0));
    for (const value of steps) {
      expect(value).toBeGreaterThanOrEqual(last);
      last = value;
    }
    // Eased: the first half of the time does more than half of the filling.
    expect(fillProgress(FILL_SECONDS / 2, 0)).toBeGreaterThan(0.5);
  });

  it('starts each next letter a little later, and never goes below zero', () => {
    expect(fillProgress(0.3, 0)).toBeGreaterThan(fillProgress(0.3, 10));
    expect(fillProgress(0.1, 10)).toBe(0); // letter 10 has not started yet
    expect(fillProgress(-5, 0)).toBe(0);
    // Everything is full a moment after the last letter has had its turn.
    expect(fillProgress(FILL_SECONDS + 19 * FILL_STAGGER, 19)).toBe(1);
  });
});

describe('fillDoneAt', () => {
  it('is when a tank has finished filling, a little later for each next letter', () => {
    expect(fillDoneAt(0)).toBe(FILL_SECONDS);
    expect(fillDoneAt(10)).toBeCloseTo(FILL_SECONDS + 10 * FILL_STAGGER, 10);
    expect(fillProgress(fillDoneAt(7), 7)).toBe(1);
    expect(fillProgress(fillDoneAt(7) - 0.1, 7)).toBeLessThan(1);
  });
});

describe('waveOffset', () => {
  it('stays within a few hundredths of a unit, so the waterline only ripples', () => {
    for (let x = -6; x <= 6; x += 0.5) {
      for (let t = 0; t < 20; t += 0.7) {
        expect(Math.abs(waveOffset(x, t, 1.3))).toBeLessThanOrEqual(MAX_WAVE + 1e-9);
      }
    }
    expect(MAX_WAVE).toBeLessThan(0.1);
  });

  it('moves over time and differs along the tank', () => {
    expect(waveOffset(0, 0, 0)).not.toBeCloseTo(waveOffset(0, 1, 0), 3);
    expect(waveOffset(0, 0, 0)).not.toBeCloseTo(waveOffset(1, 0, 0), 3);
  });
});

describe('createLetterWater', () => {
  it('is a copy of the letter pulled in by the glass wall, so the shell shows all round', () => {
    const { water, box, centre } = make('l');
    const geometry = water.front.geometry;
    geometry.computeBoundingBox();
    const inner = geometry.boundingBox!;
    // The glass letter's outline in the letter's own (centred) units.
    const outer = {
      minX: box.min.x - centre.x,
      maxX: box.max.x - centre.x,
      minY: box.min.y - centre.y,
      maxY: box.max.y - centre.y,
    };
    expect(inner.min.x).toBeGreaterThanOrEqual(outer.minX + WALL * 0.9);
    expect(inner.max.x).toBeLessThanOrEqual(outer.maxX - WALL * 0.9);
    expect(inner.min.y).toBeGreaterThanOrEqual(outer.minY + WALL * 0.9);
    expect(inner.max.y).toBeLessThanOrEqual(outer.maxY - WALL * 0.9);
    // ...and it is still a real tank, not collapsed.
    expect(inner.max.y - inner.min.y).toBeGreaterThan(1);
  });

  it('sits in the middle of the glass front to back', () => {
    const { water } = make('O');
    const geometry = water.front.geometry;
    geometry.computeBoundingBox();
    const box = geometry.boundingBox!;
    expect(Math.abs(box.min.z + box.max.z)).toBeLessThan(0.01);
    expect(box.max.z).toBeLessThan(0.5); // inside a letter that is 1 deep
  });

  it('draws the outside and, through the cut, the inside, from one set of numbers', () => {
    const { water } = make();
    const body = water.front.material as ShaderMaterial;
    const surface = water.back.material as ShaderMaterial;
    expect(water.front.geometry).toBe(water.back.geometry);
    expect(body.side).toBe(FrontSide);
    expect(surface.side).toBe(BackSide);
    // The same uniform objects, so the two faces always cut at exactly the same height.
    expect(surface.uniforms).toBe(body.uniforms);
  });

  it('is opaque, so the refracting glass can see it', () => {
    const { water } = make();
    for (const mesh of [water.front, water.back]) {
      expect((mesh.material as ShaderMaterial).transparent).toBe(false);
    }
  });

  it('does not write to the depth buffer, so the fish inside it are not hidden by its front', () => {
    const { water } = make();
    for (const mesh of [water.front, water.back]) {
      expect((mesh.material as ShaderMaterial).depthWrite).toBe(false);
    }
  });

  it('draws the inside faces first, then the outside, then leaves room after for the fish', () => {
    const { water } = make();
    expect(water.back.renderOrder).toBe(WATER_RENDER_ORDER.surface);
    expect(water.front.renderOrder).toBe(WATER_RENDER_ORDER.body);
    expect(water.back.renderOrder).toBeLessThan(water.front.renderOrder);
    expect(water.front.renderOrder).toBeLessThan(FISH_RENDER_ORDER);
  });

  it('hands its light to three as linear, and takes its colours from the tokens', () => {
    const { water } = make();
    const material = water.front.material as ShaderMaterial;
    expect(material.fragmentShader).toContain('colorspace_fragment');
    expect(material.fragmentShader).toContain('srgbToLinear');
    expect(material.uniforms.uTop!.value.toArray()).toEqual([
      parseInt(DEFAULT_TANK.top.slice(1, 3), 16) / 255,
      parseInt(DEFAULT_TANK.top.slice(3, 5), 16) / 255,
      parseInt(DEFAULT_TANK.top.slice(5, 7), 16) / 255,
    ]);
  });

  it('starts empty (the cut is under the bottom), then fills to its own level', () => {
    const { water } = make('O', 3);
    water.update(5, 0);
    expect(water.level).toBeLessThan(water.minY);

    water.update(7, 100);
    const expected = water.minY + water.fill * (water.maxY - water.minY);
    expect(water.level).toBeCloseTo(expected, 5);
    expect(water.fill).toBeCloseTo(fillFor(3), 10);
    // Under the top, so there is always a little empty glass above the water.
    expect(water.level).toBeLessThan(water.maxY);
  });

  it('rises through the fill-up without ever dropping', () => {
    const { water } = make('e', 2);
    let last = -Infinity;
    for (let i = 0; i <= 20; i += 1) {
      water.update(i, (i / 20) * (FILL_SECONDS + 1));
      expect(water.level).toBeGreaterThanOrEqual(last);
      last = water.level;
    }
  });

  it('keeps the waves moving with the scene clock', () => {
    const { water } = make();
    water.update(1.5, 100);
    const uniforms = (water.front.material as ShaderMaterial).uniforms;
    expect(uniforms.uTime!.value).toBe(1.5);
    water.update(4.25, 100);
    expect(uniforms.uTime!.value).toBe(4.25);
  });

  it('gives each tank its own wave phase', () => {
    const a = make('O', 0).water.front.material as ShaderMaterial;
    const b = make('O', 1).water.front.material as ShaderMaterial;
    expect(a.uniforms.uPhase!.value).not.toBe(b.uniforms.uPhase!.value);
  });
});
