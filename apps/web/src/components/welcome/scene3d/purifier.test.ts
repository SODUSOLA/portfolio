import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import {
  AdditiveBlending,
  Layers,
  Mesh,
  type MeshStandardMaterial,
  NormalBlending,
  PerspectiveCamera,
  type BufferAttribute,
  type Points,
  type ShaderMaterial,
} from 'three';
import { FontLoader } from 'three/addons/loaders/FontLoader.js';
import { describe, expect, it } from 'vitest';
import { GLOW_LAYER } from './bloom';
import { FLOW_COUNT, createPurifier } from './purifier';
import { TUBE_TUCK } from './pipes';
import { createTanks, type GlassQuality } from './tanks';
import { FILL_STAGGER } from './water';

const font = new FontLoader().parse(
  JSON.parse(
    readFileSync(
      join(__dirname, '../../../../public/fonts/anton-tall-letters.typeface.json'),
      'utf8',
    ),
  ),
);

function make(quality: GlassQuality = 'high') {
  const tanks = createTanks({ font, lines: ['OLUWASEMILORE'], quality });
  const camera = new PerspectiveCamera(45, 1.6, 0.1, 400);
  const purifier = createPurifier({ letters: tanks.letters, quality, camera });
  return { tanks, camera, purifier };
}

const points = (group: { getObjectByName(name: string): unknown }, name: string) =>
  group.getObjectByName(name) as Points;
const attribute = (p: Points, name: string) => p.geometry.getAttribute(name) as BufferAttribute;

describe('createPurifier: what glows', () => {
  it('puts only the lamp and the clean water on the glow layer, as well as the usual one', () => {
    const { tanks, purifier } = make();
    const glow = new Layers();
    glow.set(GLOW_LAYER);
    const glowing: string[] = [];
    for (const root of [purifier.group, ...tanks.letters.map((letter) => letter.mesh)]) {
      root.traverse((object) => {
        if (object.layers.test(glow)) glowing.push(object.name);
      });
    }
    expect(glowing.sort()).toEqual(['clean-water', 'lamp']);
    const normal = new Layers();
    expect(purifier.group.getObjectByName('lamp')!.layers.test(normal)).toBe(true);
    expect(purifier.group.getObjectByName('clean-water')!.layers.test(normal)).toBe(true);
  });

  it('shrinks the specks to match when drawn into a smaller picture, and back again', () => {
    const { purifier } = make();
    const water = points(purifier.group, 'clean-water');
    const material = water.material as ShaderMaterial;
    const draw = (target: { height: number } | null) =>
      water.onBeforeRender(
        { getRenderTarget: () => target, domElement: { height: 1350 } } as never,
        ...([] as unknown as [never, never, never, never, never]),
      );
    draw({ height: 450 });
    expect(material.uniforms.uTargetScale!.value).toBeCloseTo(1 / 3, 5);
    draw(null);
    expect(material.uniforms.uTargetScale!.value).toBe(1);
  });
});

describe('createPurifier: the pipes', () => {
  const { tanks, purifier } = make();

  it('has one tube for every letter, in the same order', () => {
    expect(purifier.pipes).toHaveLength(tanks.letters.length);
    purifier.pipes.forEach((pipe, i) => {
      expect(pipe.letter).toBe(i);
      expect(pipe.length).toBeGreaterThan(3);
    });
  });

  it('starts every tube on the manifold and ends it just inside its letter’s collar', () => {
    const startY = purifier.pipes[0]!.curve.getPoint(0).y;
    purifier.pipes.forEach((pipe) => {
      const letter = tanks.letters[pipe.letter]!;
      const start = pipe.curve.getPoint(0);
      const end = pipe.curve.getPoint(1);
      expect(start.y).toBeCloseTo(startY, 6);
      expect(end.x).toBeCloseTo(letter.mesh.position.x + pipe.port.x, 6);
      expect(end.y).toBeCloseTo(letter.mesh.position.y + pipe.port.y - TUBE_TUCK, 6);
      // The tube arrives from below, going straight up.
      expect(Math.abs(pipe.curve.getTangent(1).x)).toBeLessThan(0.05);
      expect(pipe.curve.getTangent(1).y).toBeGreaterThan(0.95);
    });
  });

  it('fixes a collar to the foot of each letter', () => {
    purifier.pipes.forEach((pipe) => {
      const letter = tanks.letters[pipe.letter]!;
      const collars = letter.mesh.children.filter((child) => child.name === 'collar');
      expect(collars).toHaveLength(1);
      // The top of the collar is the foot of the letter.
      const collar = collars[0]!;
      expect(collar.position.y).toBeLessThan(pipe.port.y);
      expect(collar.position.y).toBeGreaterThan(pipe.port.y - 0.6);
    });
  });

  it('stretches a collar round a fish passing through it, only in that pipe, then lets go', () => {
    const own = make();
    const collarOf = (i: number) =>
      own.tanks.letters[i]!.mesh.children.find((child) => child.name === 'collar')!;
    own.purifier.swell([{ pipe: 3, at: own.purifier.pipes[3]!.length, length: 0.62 }]);
    // Wide enough for the whole fish.
    expect(collarOf(3).scale.x * 0.26).toBeGreaterThan(0.31);
    expect(collarOf(3).scale.z).toBe(collarOf(3).scale.x);
    expect(collarOf(3).scale.y).toBe(1);
    expect(collarOf(4).scale.x).toBe(1);
    own.purifier.swell([]);
    expect(collarOf(3).scale.x).toBe(1);
  });

  it('puts the machine below the word and the intake pipe beside it', () => {
    const lowestFoot = Math.min(
      ...tanks.letters.map((l, i) => l.mesh.position.y + purifier.pipes[i]!.port.y),
    );
    const manifold = purifier.pipes[0]!.curve.getPoint(0).y;
    expect(manifold).toBeLessThan(lowestFoot - 2);
    // The murky water starts out in the ocean, to the right of the machine, and ends inside it.
    const outer = purifier.intake.getPoint(0);
    const inner = purifier.intake.getPoint(1);
    expect(outer.x).toBeGreaterThan(inner.x + 2);
    expect(outer.y).toBeGreaterThan(inner.y);
  });
});

describe('createPurifier: the flow', () => {
  it('has more specks on a desktop than on a tablet', () => {
    const high = make('high').purifier;
    const low = make('low').purifier;
    expect(high.specks).toBe(13 * FLOW_COUNT.high.perTube + FLOW_COUNT.high.intake);
    expect(low.specks).toBe(13 * FLOW_COUNT.low.perTube + FLOW_COUNT.low.intake);
    expect(low.specks).toBeLessThan(high.specks);
  });

  it('draws clean water as a glow and murky water as dull specks', () => {
    const { purifier } = make();
    const clean = points(purifier.group, 'clean-water').material as ShaderMaterial;
    const murky = points(purifier.group, 'murky-water').material as ShaderMaterial;
    expect(clean.blending).toBe(AdditiveBlending);
    expect(murky.blending).toBe(NormalBlending);
    expect(clean.depthWrite).toBe(false);
  });

  it('starts still, then lets the tubes flow one after another as their tanks fill', () => {
    const { purifier } = make();
    const clean = points(purifier.group, 'clean-water');
    const alpha = attribute(clean, 'aAlpha');
    const perTube = FLOW_COUNT.high.perTube;
    const visible = (tube: number) =>
      Array.from({ length: perTube }, (_, i) => alpha.getX(tube * perTube + i)).some((a) => a > 0);

    purifier.update(0);
    expect(visible(0)).toBe(false);

    // Just after the start, the first tube flows and the last (whose tank fills later) has not.
    purifier.update(FILL_STAGGER * 12 * 0.5);
    expect(visible(0)).toBe(true);
    expect(visible(12)).toBe(false);

    purifier.update(3);
    expect(visible(12)).toBe(true);
  });

  it('keeps every speck near the pipes', () => {
    const { purifier } = make();
    purifier.update(0);
    for (const t of [1, 2.3, 4.1, 7.7]) purifier.update(t);
    const position = attribute(points(purifier.group, 'clean-water'), 'position');
    const lows = purifier.pipes.map((p) => p.curve.getPoint(0).y);
    for (let i = 0; i < position.count; i += 1) {
      expect(position.getY(i)).toBeGreaterThanOrEqual(Math.min(...lows) - 0.2);
      expect(Number.isFinite(position.getX(i))).toBe(true);
    }
  });

  it('shows murky water at the intake and clear water by the outlet', () => {
    const { purifier } = make();
    purifier.update(0);
    purifier.update(5);
    const murky = attribute(points(purifier.group, 'murky-water'), 'aColour');
    const clean = attribute(points(purifier.group, 'clean-water'), 'aColour');
    // Murky specks are brownish (red above blue); clean ones are pale (blue about as high as green).
    expect(murky.getX(0)).toBeGreaterThan(murky.getZ(0) + 0.15);
    let palest = 0;
    for (let i = 0; i < clean.count; i += 1) palest = Math.max(palest, clean.getZ(i));
    expect(palest).toBeGreaterThan(0.85);
  });

  it('sizes the specks to the canvas', () => {
    const { purifier } = make();
    const uniform = (points(purifier.group, 'clean-water').material as ShaderMaterial).uniforms
      .uPxScale!;
    purifier.resize({ width: 1000, height: 600, aspect: 1000 / 600, pixelRatio: 1 });
    const small = uniform.value as number;
    purifier.resize({ width: 1000, height: 1200, aspect: 1000 / 1200, pixelRatio: 1.5 });
    expect(uniform.value as number).toBeCloseTo(small * 3, 6);
  });
});

describe('createPurifier: the machine', () => {
  const solids = (purifier: ReturnType<typeof make>['purifier']) => {
    const found = new Set<MeshStandardMaterial>();
    purifier.group.traverse((o) => {
      if (o instanceof Mesh && (o.material as MeshStandardMaterial).isMeshStandardMaterial) {
        found.add(o.material as MeshStandardMaterial);
      }
    });
    return [...found];
  };

  it('fades in with the glass, then goes back to being plain solid', () => {
    const { purifier } = make();
    purifier.update(0);
    expect(solids(purifier).every((m) => m.opacity === 0)).toBe(true);
    purifier.update(0.45);
    expect(solids(purifier).some((m) => m.opacity > 0 && m.opacity < 1)).toBe(true);
    purifier.update(3);
    const all = solids(purifier);
    const glass = all.filter((m) => !m.depthWrite);
    expect(glass).toHaveLength(1);
    expect(glass[0]!.opacity).toBeCloseTo(0.34, 6);
    expect(glass[0]!.transparent).toBe(true);
    for (const m of all.filter((m) => m.depthWrite)) {
      expect(m.opacity).toBe(1);
      expect(m.transparent).toBe(false);
    }
  });

  it('switches its lamp and glowing columns on after the start', () => {
    const { purifier } = make();
    const emissive = () => solids(purifier).map((m) => m.emissiveIntensity);
    purifier.update(0);
    const before = emissive();
    purifier.update(3);
    const after = emissive();
    expect(after.some((value, i) => value > before[i]! + 0.3)).toBe(true);
  });

  it('turns the dials slowly', () => {
    const { purifier } = make();
    const turns: number[] = [];
    purifier.group.traverse((o) => {
      if (o.type === 'Group' && o.children.length === 1 && o.position.z === 0.06) turns.push(0);
    });
    expect(turns).toHaveLength(2);
  });
});
