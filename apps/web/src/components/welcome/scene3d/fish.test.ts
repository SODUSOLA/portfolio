import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { FontLoader } from 'three/addons/loaders/FontLoader.js';
import {
  Color,
  Matrix4,
  Vector3,
  type InstancedMesh,
  type ShaderMaterial,
  type Texture,
} from 'three';
import { describe, expect, it } from 'vitest';
import type { SkillCategory } from '@portfolio/shared';
import { clearance } from './containment';
import {
  FISH_RENDER_ORDER,
  HOLD_GROW,
  LOGO_TILT,
  REVEAL_DELAY,
  REVEAL_SECONDS,
  createFish,
  placeFish,
  placementLetters,
  roomiestWater,
} from './fish';
import { SCHOOL_COUNT, SPAWN_LIMIT, planFish, type FishKind } from './fish-settings';
import { BASE_LENGTH, FISH_Z_RANGE, HALF_HEIGHT, MARGIN, roomFor } from './fish-size';
import { styleFor } from './logos';
import { createTanks } from './tanks';
import { MAX_WAVE, WALL, fillDoneAt } from './water';

const font = new FontLoader().parse(
  JSON.parse(
    readFileSync(
      join(__dirname, '../../../../public/fonts/anton-tall-letters.typeface.json'),
      'utf8',
    ),
  ),
);
const skills = JSON.parse(
  readFileSync(join(__dirname, '../../../../../api/src/content/skills.json'), 'utf8'),
) as SkillCategory[];
const plan = planFish(skills);

const tanks = (quality: 'high' | 'low' = 'high') =>
  createTanks({ font, lines: ['OLUWASEMILORE'], quality });

describe('placeFish', () => {
  const high = tanks('high');
  const letters = placementLetters(high.letters);
  const placed = placeFish(plan, 'high', letters);

  it('gives the big Python the longest stretch of open water, not a cramped corner', () => {
    const hero = placed.find((fish) => fish.type === 'hero')!;
    const home = roomiestWater(letters, hero.size)!;
    expect(hero.letter).toBe(home.letter);
    expect(home.spots).toContainEqual({ x: hero.x, y: hero.y });
    const spread = (values: number[]) => Math.max(...values) - Math.min(...values);
    const span =
      spread(home.spots.map((spot) => spot.x)) + spread(home.spots.map((spot) => spot.y));
    expect(span).toBeGreaterThan(3);
    for (const spot of home.spots) {
      expect(clearance(letters[home.letter]!.outline, spot.x, spot.y)).toBeGreaterThanOrEqual(
        roomFor(hero.size),
      );
    }
  });

  it('has nowhere to send a swimmer too big for every letter', () => {
    expect(roomiestWater(letters, 80)).toBeNull();
  });

  it('places every swimmer on a desktop: one hero and three of each school', () => {
    const schools = plan.filter((kind) => kind.type === 'school').length;
    expect(placed).toHaveLength(1 + schools * SCHOOL_COUNT);
    expect(placed.filter((fish) => fish.type === 'hero')).toHaveLength(1);
    expect(placed.find((fish) => fish.type === 'hero')!.name).toBe('Python');
    for (const kind of plan) {
      expect(placed.filter((fish) => fish.name === kind.name)).toHaveLength(kind.count);
    }
  });

  it('places fewer on a tablet, but still some of every kind', () => {
    const tablet = placeFish(plan, 'low', placementLetters(tanks('low').letters));
    expect(tablet.length).toBeLessThan(placed.length);
    expect(tablet.length).toBeGreaterThan(20);
    for (const kind of plan) expect(tablet.some((fish) => fish.name === kind.name)).toBe(true);
  });

  it('puts the same fish in the same places every time', () => {
    expect(placeFish(plan, 'high', placementLetters(tanks('high').letters))).toEqual(placed);
  });

  it('keeps every fish inside its letter, with room for the glass wall and its own size', () => {
    for (const fish of placed) {
      const length = BASE_LENGTH * fish.size;
      const room = clearance(letters[fish.letter]!.outline, fish.x, fish.y);
      // At least half the wall plus half the fish: nothing pokes out of the glass.
      expect(room).toBeGreaterThan(WALL * 0.5 + length * 0.3);
    }
  });

  it('keeps every fish under the highest waterline, and above the floor of the tank', () => {
    for (const fish of placed) {
      const letter = letters[fish.letter]!;
      const half = HALF_HEIGHT * BASE_LENGTH * fish.size;
      expect(fish.y + half + MARGIN).toBeLessThanOrEqual(letter.top + 1e-9);
      expect(fish.y - half - MARGIN).toBeGreaterThanOrEqual(letter.minY - 1e-9);
      expect(letter.top).toBeLessThan(high.letters[fish.letter]!.water.maxY - MAX_WAVE * 0.5);
    }
  });

  it('keeps every fish in the middle of the water front to back', () => {
    for (const fish of placed) expect(Math.abs(fish.z)).toBeLessThanOrEqual(FISH_Z_RANGE);
  });

  it('never lets two fish in one tank overlap', () => {
    for (let tank = 0; tank < letters.length; tank += 1) {
      const here = placed.filter((fish) => fish.letter === tank);
      for (const a of here) {
        for (const b of here) {
          if (a === b) continue;
          const reach = (BASE_LENGTH * (a.size + b.size)) / 2;
          // Closer than half the average length in both directions would be an overlap.
          expect(Math.hypot(a.x - b.x, (a.y - b.y) * 2)).toBeGreaterThan(reach * 0.3);
        }
      }
    }
  });

  it("spreads each skill's fish over several tanks, and uses most of the name", () => {
    for (const kind of plan.filter((k) => k.type === 'school')) {
      const tanksUsed = new Set(placed.filter((f) => f.name === kind.name).map((f) => f.letter));
      expect(tanksUsed.size).toBeGreaterThanOrEqual(2);
    }
    expect(new Set(placed.map((fish) => fish.letter)).size).toBeGreaterThan(letters.length / 2);
  });

  it('faces fish both ways and gives them different phases', () => {
    expect(new Set(placed.map((fish) => fish.facing))).toEqual(new Set([1, -1]));
    expect(new Set(placed.map((fish) => fish.phase.toFixed(3))).size).toBeGreaterThan(
      placed.length * 0.9,
    );
  });

  it('leaves out a fish that finds no room, rather than squeezing it in', () => {
    const giant: FishKind = { ...plan[1]!, size: 40, count: 3, type: 'school' };
    expect(placeFish([giant], 'high', letters)).toEqual([]);
  });

  it('places nothing for an empty plan or no tanks', () => {
    expect(placeFish([], 'high', letters)).toEqual([]);
    expect(placeFish(plan, 'high', [])).toEqual([]);
  });
});

describe('looking at and spawning swimmers', () => {
  const make = (extra: Partial<FishKind> = {}) => {
    const t = tanks('high');
    const fish = createFish({
      letters: t.letters,
      plan: plan.map((kind) => (kind.name === 'Docker' ? { ...kind, ...extra } : kind)),
      quality: 'high',
    });
    t.group.add(fish.group);
    let now = 0;
    /** Moves time on to `time`, a frame at a time. */
    const to = (time: number) => {
      for (; now <= time; now += 0.1) {
        t.update(now);
        fish.update(now);
      }
    };
    to(0);
    return { t, fish, to, mesh: () => fish.meshes[0] as InstancedMesh };
  };
  const indexOf = (fish: ReturnType<typeof make>['fish'], name: string) =>
    fish.placed.findIndex((placed) => placed.name === name);
  const scaleOf = (made: ReturnType<typeof make>, index: number) => {
    const matrix = new Matrix4();
    made.mesh().getMatrixAt(made.fish.slots[index]!, matrix);
    return new Vector3().setFromMatrixScale(matrix);
  };

  it('cannot be pointed at before its tank has filled', () => {
    const { fish, to } = make();
    expect(fish.sight(0, new Vector3())).toBeNull();
    to(12);
    const sight = fish.sight(0, new Vector3())!;
    expect(sight.radius).toBeGreaterThan(0.2);
  });

  it('shows the one being looked at at twice the size, in front, and holds it still', () => {
    const made = make();
    const { fish, to } = made;
    to(12);
    const index = indexOf(fish, 'Docker');
    const before = scaleOf(made, index).x;
    fish.select(index);
    expect(fish.selected).toBe(index);
    to(14);
    expect(scaleOf(made, index).x).toBeCloseTo(before * (1 + HOLD_GROW), 2);
    expect(fish.swim.swimmers[index]!.held).toBe(true);
    const at = fish.sight(index, new Vector3())!;
    expect(at.position.z).toBeGreaterThan(0.5);
    fish.select(null);
    to(16);
    expect(scaleOf(made, index).x).toBeCloseTo(before, 2);
    expect(fish.swim.swimmers[index]!.held).toBe(false);
  });

  it('holds only one at a time', () => {
    const { fish, to } = make();
    to(12);
    fish.select(1);
    fish.select(2);
    expect(fish.swim.swimmers[1]!.held).toBe(false);
    expect(fish.swim.swimmers[2]!.held).toBe(true);
  });

  it('says what a swimmer is called, and its line only once one is written', () => {
    const { fish } = make({ description: 'Ships in boxes' });
    expect(fish.about(indexOf(fish, 'Python'))).toEqual({ name: 'Python' });
    expect(fish.about(indexOf(fish, 'Docker'))).toEqual({
      name: 'Docker',
      description: 'Ships in boxes',
    });
  });

  it('calls NumPy out of Python, three at most, each in the same letter wearing its own logo', () => {
    const made = make();
    const { fish, to, mesh } = made;
    to(12);
    const python = indexOf(fish, 'Python');
    const count = fish.placed.length;
    const first = fish.spawn(python)!;
    expect(first).toBe(count);
    expect(fish.placed[first]!.name).toBe('NumPy');
    expect(fish.swim.swimmers[first]!.letter).toBe(fish.swim.swimmers[python]!.letter);
    expect(mesh().count).toBe(count + 1);
    const cells = fish.geometry.getAttribute('aCell');
    const tails = fish.geometry.getAttribute('aTail');
    const colour = new Color(styleFor('NumPy').tail);
    expect(tails.getZ(fish.slots[first]!)).toBeCloseTo(colour.b, 5);
    expect([cells.getX(fish.slots[first]!), cells.getY(fish.slots[first]!)]).not.toEqual([
      cells.getX(fish.slots[python]!),
      cells.getY(fish.slots[python]!),
    ]);
    // It grows out of its parent.
    to(12.1);
    expect(scaleOf(made, first).x).toBeLessThan(0.3);
    to(14);
    expect(scaleOf(made, first).x).toBeCloseTo(BASE_LENGTH, 2);

    expect(fish.spawn(python)).not.toBeNull();
    expect(fish.spawn(python)).not.toBeNull();
    expect(fish.spawn(python)).toBeNull();
    expect(mesh().count).toBe(count + SPAWN_LIMIT);
  });

  it('calls Node.js out of any JavaScript, three in all', () => {
    const { fish, to } = make();
    to(12);
    const javascript = fish.placed
      .map((placed, index) => (placed.name === 'JavaScript' ? index : -1))
      .filter((index) => index >= 0);
    const made = [...javascript, ...javascript].map((index) => fish.spawn(index));
    expect(made.filter((index) => index !== null)).toHaveLength(SPAWN_LIMIT);
    expect(fish.placed.filter((placed) => placed.name === 'Node.js')).toHaveLength(SPAWN_LIMIT);
  });

  it('spawns nothing from the others, or from what was spawned', () => {
    const { fish, to } = make();
    to(12);
    expect(fish.spawn(indexOf(fish, 'Docker'))).toBeNull();
    const child = fish.spawn(indexOf(fish, 'Python'))!;
    expect(fish.spawn(child)).toBeNull();
    expect(fish.spawn(9999)).toBeNull();
  });

  it('keeps every spawned swimmer inside its letter and the water', () => {
    const { t, fish, to } = make();
    to(12);
    const python = indexOf(fish, 'Python');
    for (let i = 0; i < SPAWN_LIMIT; i += 1) fish.spawn(python);
    const letters = placementLetters(t.letters);
    for (let time = 12; time < 30; time += 0.5) {
      to(time);
      for (const swimmer of fish.swim.swimmers) {
        if (swimmer.state === 'travelling') continue;
        const room = clearance(letters[swimmer.letter]!.outline, swimmer.x, swimmer.y);
        expect(room).toBeGreaterThanOrEqual(swimmer.room - 1e-9);
        expect(swimmer.y).toBeLessThanOrEqual(swimmer.highest + 1e-9);
      }
    }
  });
});

describe('createFish', () => {
  const make = (quality: 'high' | 'low' = 'high') => {
    const t = tanks(quality);
    return { t, fish: createFish({ letters: t.letters, plan, quality }) };
  };
  /** The matrix of swimmer number `index`, wherever it is in the mesh. */
  const matrixOf = (fish: ReturnType<typeof make>['fish'], index: number) => {
    const matrix = new Matrix4();
    fish.meshes[0]!.getMatrixAt(fish.slots[index]!, matrix);
    return matrix;
  };

  it('draws every swimmer with one instanced mesh, each in its own slot', () => {
    const { fish } = make();
    expect(fish.meshes.map((mesh) => mesh.name)).toEqual(['swimmers']);
    const mesh = fish.meshes[0] as InstancedMesh;
    expect(mesh.isInstancedMesh).toBe(true);
    expect(mesh.count).toBe(fish.placed.length);
    expect(mesh.renderOrder).toBe(FISH_RENDER_ORDER);
    expect(mesh.geometry).toBe(fish.geometry);
    expect(mesh.material).toBe(fish.material);
    expect([...fish.slots].sort((a, b) => a - b)).toEqual(fish.placed.map((_f, i) => i));
  });

  it('draws the hero last, so it passes in front of the schools', () => {
    const { fish } = make();
    const hero = fish.placed.findIndex((f) => f.type === 'hero');
    expect(fish.slots[hero]).toBe(fish.placed.length - 1);
  });

  it("gives every swimmer its skill's logo and a tail in the logo's colour", () => {
    const { fish } = make();
    const cells = fish.geometry.getAttribute('aCell');
    const tails = fish.geometry.getAttribute('aTail');
    const cellOf = new Map<string, string>();
    fish.placed.forEach((placed, index) => {
      const slot = fish.slots[index]!;
      const cell = `${cells.getX(slot)},${cells.getY(slot)}`;
      expect(cellOf.get(placed.name) ?? cell).toBe(cell);
      cellOf.set(placed.name, cell);
      const colour = new Color(styleFor(placed.name).tail);
      expect(tails.getX(slot)).toBeCloseTo(colour.r, 5);
      expect(tails.getY(slot)).toBeCloseTo(colour.g, 5);
      expect(tails.getZ(slot)).toBeCloseTo(colour.b, 5);
    });
    // No two skills share a logo.
    expect(new Set(cellOf.values()).size).toBe(plan.length);
  });

  it('is drawn after the glass (in the transparent group), so the logos stay sharp', () => {
    const { t, fish } = make();
    expect(fish.material.transparent).toBe(true);
    expect(fish.material.depthTest).toBe(true);
    // Solid parts hide what is behind them: the collars hide a swimmer entering a pipe.
    expect(fish.material.depthWrite).toBe(true);
    // The glass is drawn before it, and writes no depth that could hide the fish.
    expect(t.material.depthWrite).toBe(false);
  });

  it('never mirrors a logo: the shader only narrows it, and moves the tail to the other side', () => {
    const shader = (make().fish.material as ShaderMaterial).vertexShader;
    expect(shader).toContain('p.x = (p.x + 0.180) * aTurn;'); // the tail
    expect(shader).toContain('p.x = p.x * max(abs(aTurn), 0.45) + 0.180 * aTurn;'); // the logo
  });

  it('frees the logo picture along with the material', () => {
    const { fish } = make();
    const texture = (fish.material as ShaderMaterial).uniforms.uAtlas!.value as Texture;
    let freed = false;
    texture.addEventListener('dispose', () => (freed = true));
    fish.material.dispose();
    expect(freed).toBe(true);
  });

  it('is not culled, since the fish move about inside their own meshes', () => {
    const { fish } = make();
    for (const mesh of fish.meshes) expect(mesh.frustumCulled).toBe(false);
  });

  it('starts every fish unseen, then grows it once its tank has filled', () => {
    const { t, fish } = make();
    const hero = fish.placed.findIndex((f) => f.type === 'hero');
    const heroFish = fish.placed[hero]!;
    const scaleOf = () => new Vector3().setFromMatrixScale(matrixOf(fish, hero)).x;

    t.update(0);
    fish.update(0);
    expect(scaleOf()).toBeLessThan(1e-3);

    const start = fillDoneAt(heroFish.letter) + REVEAL_DELAY;
    t.update(start - 0.01);
    fish.update(start - 0.01);
    expect(scaleOf()).toBeLessThan(1e-3);

    t.update(start + REVEAL_SECONDS / 2);
    fish.update(start + REVEAL_SECONDS / 2);
    expect(scaleOf()).toBeGreaterThan(0.01);
    expect(scaleOf()).toBeLessThan(BASE_LENGTH * heroFish.size);

    t.update(start + REVEAL_SECONDS + 1);
    fish.update(start + REVEAL_SECONDS + 1);
    expect(scaleOf()).toBeCloseTo(BASE_LENGTH * heroFish.size, 5);
  });

  it('draws each fish where the simulation has it, in its own tank', () => {
    const { t, fish } = make();
    const index = fish.placed.findIndex((f) => f.type === 'school');
    const target = fish.swim.swimmers[index]!;
    for (const time of [20, 21.3, 23.9]) {
      t.update(time);
      fish.update(time);
      const world = new Vector3().setFromMatrixPosition(matrixOf(fish, index));
      // Bring it back into the tank's own space and compare with where the simulation put it.
      const tank = t.letters[target.letter]!.mesh;
      tank.updateMatrix();
      const local = world.applyMatrix4(tank.matrix.clone().invert());
      expect(local.x).toBeCloseTo(target.x, 6);
      expect(local.y).toBeCloseTo(target.y, 6);
      expect(local.z).toBeCloseTo(target.z, 6);
    }
  });

  it('moves the fish as time passes, but not on the very first frame', () => {
    const { t, fish } = make();
    t.update(5);
    fish.update(5);
    const first = fish.swim.swimmers.map((s) => [s.x, s.y]);
    expect(fish.swim.time).toBe(0);
    for (let time = 5.1; time < 7; time += 0.1) {
      t.update(time);
      fish.update(time);
    }
    expect(fish.swim.time).toBeGreaterThan(1.5);
    expect(fish.swim.swimmers.map((s) => [s.x, s.y])).not.toEqual(first);
  });

  it('tells the shader which way each one is heading, and never flips the logo itself', () => {
    const { t, fish } = make();
    t.update(30);
    fish.update(30);
    fish.update(40);
    const turns = fish.geometry.getAttribute('aTurn');
    fish.swim.swimmers.forEach((swimmer, index) => {
      expect(turns.getX(fish.slots[index]!)).toBeCloseTo(Math.cos(swimmer.yaw), 5);
      const matrix = matrixOf(fish, index);
      expect(matrix.determinant()).toBeGreaterThan(0);
      // The logo's own right-hand side stays on the right.
      expect(new Vector3(1, 0, 0).transformDirection(matrix).x).toBeGreaterThan(0.9);
    });
  });

  it('tilts the nose the way the fish is going, whichever side the nose is on', () => {
    const { t, fish } = make();
    const index = fish.placed.findIndex((f) => f.type === 'school');
    const swimmer = fish.swim.swimmers[index]!;
    for (const [yaw, nose] of [
      [0, 1],
      [Math.PI, -1],
    ] as const) {
      swimmer.pitch = 0.4;
      swimmer.yaw = yaw;
      t.update(30);
      fish.swim.advance(0); // no step: pitch stays as set
      fish.update(30);
      const tip = new Vector3(nose, 0, 0).transformDirection(matrixOf(fish, index));
      expect(tip.y).toBeCloseTo(Math.sin(0.4 * LOGO_TILT), 5); // pointing up
    }
  });

  it('draws a fish that is in the pipes where the pipes are, full size, not where its tank is', () => {
    const { t, fish } = make();
    const index = fish.swim.swimmers.findIndex((f) => f.type === 'school');
    const swimmer = fish.swim.swimmers[index]!;
    fish.swim.depart(index, { x: 1.5, y: -6, z: 0, yaw: 0, pitch: 0 });
    t.update(30);
    fish.update(30);
    fish.update(40); // ten seconds on: fully revealed
    const matrix = matrixOf(fish, index);
    const position = new Vector3().setFromMatrixPosition(matrix);
    // In the tanks' own space (the fish group's), not carried by its letter.
    expect(position.x).toBeCloseTo(1.5, 6);
    expect(position.y).toBeCloseTo(-6, 6);
    expect(new Vector3().setFromMatrixScale(matrix).x).toBeCloseTo(swimmer.length, 6);
  });

  it('gives fish hopping only when it is given the pipes', () => {
    const t = tanks();
    expect(createFish({ letters: t.letters, plan, quality: 'high' }).hops).toBeUndefined();
  });

  it('puts fewer fish in the tanks on a tablet', () => {
    expect(make('low').fish.placed.length).toBeLessThan(make('high').fish.placed.length);
  });

  it('can be built with no fish at all', () => {
    const t = tanks();
    const fish = createFish({ letters: t.letters, plan: [], quality: 'high' });
    expect(fish.meshes).toEqual([]);
    expect(fish.placed).toEqual([]);
    fish.update(1); // does nothing, and does not throw
  });
});
