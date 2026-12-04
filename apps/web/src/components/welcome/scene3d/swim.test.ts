import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { FontLoader } from 'three/addons/loaders/FontLoader.js';
import type { SkillCategory } from '@portfolio/shared';
import { describe, expect, it } from 'vitest';
import { clearance, type Outline } from './containment';
import { placeFish, placementLetters, type PlacedFish } from './fish';
import { planFish } from './fish-settings';
import { halfHeightFor, lengthFor, roomFor, type PlacementLetter } from './fish-size';
import {
  STARTLE_SECONDS,
  STARTLE_SPEED,
  CRUISE,
  MAX_ADVANCE,
  MAX_PITCH,
  MAX_SPEED_FACTOR,
  SWIM_STEP,
  TURN_RATE,
  createSwim,
} from './swim';
import { createTanks } from './tanks';

// ---------- a plain open tank, for testing one rule at a time ----------

const square = (half: number): Outline => ({
  rings: [
    [
      { x: -half, y: -half },
      { x: half, y: -half },
      { x: half, y: half },
      { x: -half, y: half },
    ],
  ],
  minX: -half,
  maxX: half,
  minY: -half,
  maxY: half,
});
/** A 10 x 10 tank with water up to 4: plenty of room, so only the rule being tested matters. */
const open: PlacementLetter = { outline: square(5), minY: -5, top: 4 };

const fishAt = (x: number, y: number, extra: Partial<PlacedFish> = {}): PlacedFish => ({
  name: 'SQL',
  type: 'school',
  size: 1,
  letter: 0,
  x,
  y,
  z: 0,
  facing: 1,
  phase: 0,
  ...extra,
});

const seconds = (swim: ReturnType<typeof createSwim>, time: number) => {
  for (let i = 0; i < Math.round(time / SWIM_STEP); i += 1) swim.step();
};

describe('createSwim', () => {
  it('starts each fish where it was placed, going the way it faces, at its cruising speed', () => {
    const swim = createSwim([fishAt(0, 0), fishAt(1, 1, { facing: -1 })], [open]);
    const [a, b] = swim.swimmers;
    expect([a!.x, a!.y]).toEqual([0, 0]);
    expect(a!.vx).toBeGreaterThan(0);
    expect(b!.vx).toBeLessThan(0);
    expect(Math.hypot(a!.vx, a!.vy)).toBeCloseTo(lengthFor(1) * CRUISE.school, 10);
    expect(b!.yaw).toBeCloseTo(Math.PI, 10);
    expect(swim.time).toBe(0);
  });

  it('makes the hero slower than the school fish, in step with its size', () => {
    const swim = createSwim([fishAt(0, 0), fishAt(2, 0, { type: 'hero', size: 1.6 })], [open]);
    const [school, hero] = swim.swimmers;
    expect(hero!.cruise).toBeLessThan(school!.cruise);
    expect(hero!.maxSpeed).toBeLessThan(school!.maxSpeed);
  });

  it('is the same every time for the same fish and seed, and differs for another seed', () => {
    const placed = [fishAt(0, 0), fishAt(1, 0.5), fishAt(-1, -0.5, { facing: -1 })];
    const run = (seed?: number) => {
      const swim = createSwim(placed, [open], seed);
      seconds(swim, 5);
      return swim.swimmers.map((s) => [s.x, s.y]);
    };
    expect(run()).toEqual(run());
    expect(run(1)).not.toEqual(run(2));
  });
});

describe('advance', () => {
  it('takes whole fixed steps, however the time is cut up', () => {
    const placed = [fishAt(0, 0), fishAt(1, 0.5)];
    const whole = createSwim(placed, [open]);
    whole.advance(MAX_ADVANCE);
    const pieces = createSwim(placed, [open]);
    for (let i = 0; i < 6; i += 1) pieces.advance(MAX_ADVANCE / 6);
    expect(whole.time).toBeCloseTo(MAX_ADVANCE, 6);
    expect(pieces.time).toBeCloseTo(whole.time, 6);
    expect(pieces.swimmers.map((s) => s.x)).toEqual(whole.swimmers.map((s) => s.x));
  });

  it('does not lose a step to rounding over 60 frames of a sixtieth of a second', () => {
    const swim = createSwim([fishAt(0, 0)], [open]);
    for (let i = 0; i < 60; i += 1) swim.advance(1 / 60);
    expect(swim.time).toBeCloseTo(1, 6);
  });

  it('never tries to catch up on a long pause, and ignores negative time', () => {
    const swim = createSwim([fishAt(0, 0)], [open]);
    swim.advance(30);
    expect(swim.time).toBeLessThanOrEqual(MAX_ADVANCE + 1e-9);
    const before = swim.time;
    swim.advance(-5);
    expect(swim.time).toBe(before);
  });
});

describe('the rules', () => {
  it('separation: fish on top of each other swim apart', () => {
    const swim = createSwim([fishAt(0, 0), fishAt(0.1, 0)], [open]);
    const gap = () =>
      Math.hypot(
        swim.swimmers[0]!.x - swim.swimmers[1]!.x,
        swim.swimmers[0]!.y - swim.swimmers[1]!.y,
      );
    const start = gap();
    seconds(swim, 1.5);
    expect(gap()).toBeGreaterThan(start * 3);
  });

  it('separation: two fish exactly on the same spot still get pushed apart', () => {
    const swim = createSwim([fishAt(0, 0), fishAt(0, 0)], [open]);
    seconds(swim, 1);
    expect(
      Math.hypot(
        swim.swimmers[0]!.x - swim.swimmers[1]!.x,
        swim.swimmers[0]!.y - swim.swimmers[1]!.y,
      ),
    ).toBeGreaterThan(0.1);
  });

  it('alignment: neighbours going different ways end up going the same way', () => {
    const swim = createSwim([fishAt(-0.5, 0), fishAt(0.5, 0.3)], [open]);
    const [a, b] = swim.swimmers;
    a!.vx = 0.4;
    a!.vy = 0;
    b!.vx = -0.1;
    b!.vy = 0;
    seconds(swim, 2);
    const dot =
      (a!.vx * b!.vx + a!.vy * b!.vy) / (Math.hypot(a!.vx, a!.vy) * Math.hypot(b!.vx, b!.vy));
    expect(dot).toBeGreaterThan(0.5);
  });

  it('cohesion: fish that are apart (but in sight) drift together', () => {
    const swim = createSwim([fishAt(-0.7, 0), fishAt(0.7, 0)], [open]);
    for (const fish of swim.swimmers) {
      fish.vx = 0;
      fish.vy = 0;
    }
    const gap = () => Math.abs(swim.swimmers[0]!.x - swim.swimmers[1]!.x);
    const start = gap();
    seconds(swim, 1);
    expect(gap()).toBeLessThan(start);
  });

  it('only looks at fish in its own tank: a fish in another letter changes nothing', () => {
    const alone = createSwim([fishAt(0, 0)], [open, open]);
    const watched = createSwim([fishAt(0, 0), fishAt(0.05, 0, { letter: 1 })], [open, open]);
    seconds(alone, 4);
    seconds(watched, 4);
    expect([watched.swimmers[0]!.x, watched.swimmers[0]!.y]).toEqual([
      alone.swimmers[0]!.x,
      alone.swimmers[0]!.y,
    ]);
  });

  it('the hero does not flock: a school fish next to it is the one that gives way', () => {
    const swim = createSwim(
      [fishAt(0, 0, { type: 'hero', size: 1.6 }), fishAt(0.3, 0, { facing: -1 })],
      [open],
    );
    const [hero, mate] = swim.swimmers;
    seconds(swim, 0.5);
    const moved = (fish: NonNullable<typeof hero>, x: number, y: number) =>
      Math.hypot(fish.x - x, fish.y - y);
    expect(moved(mate!, 0.3, 0)).toBeGreaterThan(moved(hero!, 0, 0));
    expect(Math.hypot(hero!.x - mate!.x, hero!.y - mate!.y)).toBeGreaterThan(0.4);
  });

  it('keeps every fish moving, at a speed between slow and fast', () => {
    const swim = createSwim([fishAt(-3, 0), fishAt(3, 1), fishAt(0, -2)], [open]);
    for (let i = 0; i < 600; i += 1) {
      swim.step();
      for (const fish of swim.swimmers) {
        const speed = Math.hypot(fish.vx, fish.vy);
        expect(speed).toBeLessThanOrEqual(fish.cruise * MAX_SPEED_FACTOR + 1e-9);
        if (i > 120) expect(speed).toBeGreaterThan(fish.cruise * 0.2);
      }
    }
  });

  it('wander: the fish do not swim in straight lines for ever', () => {
    const swim = createSwim([fishAt(0, 0)], [{ outline: square(500), minY: -500, top: 500 }]);
    const fish = swim.swimmers[0]!;
    const headings = new Set<string>();
    for (let i = 0; i < 600; i += 1) {
      swim.step();
      if (i % 60 === 0) headings.add(Math.atan2(fish.vy, fish.vx).toFixed(2));
    }
    expect(headings.size).toBeGreaterThan(5);
  });
});

describe('walls', () => {
  it('turns a fish heading for the glass, and it never goes through', () => {
    // A fish heading straight at the right-hand wall.
    const swim = createSwim([fishAt(3, 0)], [open]);
    const fish = swim.swimmers[0]!;
    fish.vx = fish.cruise;
    fish.vy = 0;
    let nearest = Infinity;
    for (let i = 0; i < 1200; i += 1) {
      swim.step();
      nearest = Math.min(nearest, 5 - fish.x - fish.room);
    }
    expect(nearest).toBeGreaterThanOrEqual(-1e-9); // never through the wall
  });

  it('keeps a fish under the waterline and above the floor, whatever it does', () => {
    const swim = createSwim([fishAt(0, 3.5), fishAt(0, -4.5)], [open]);
    swim.swimmers[0]!.vy = 0.5;
    swim.swimmers[1]!.vy = -0.5;
    for (let i = 0; i < 1200; i += 1) {
      swim.step();
      for (const fish of swim.swimmers) {
        expect(fish.y).toBeLessThanOrEqual(fish.highest + 1e-9);
        expect(fish.y).toBeGreaterThanOrEqual(fish.lowest - 1e-9);
      }
    }
  });

  it('pushes a fish that is somehow outside back to where it fits', () => {
    const swim = createSwim([fishAt(0, 0)], [open]);
    const fish = swim.swimmers[0]!;
    fish.x = 5.1; // through the wall
    fish.lastX = 0;
    swim.step();
    expect(clearance(open.outline, fish.x, fish.y) - fish.room).toBeGreaterThanOrEqual(-1e-9);
  });

  it('puts a fish back where it was, still, when there is nowhere better in reach', () => {
    // A tank so narrow that no fish fits anywhere: the only valid place is the old one.
    const tight: PlacementLetter = { outline: square(0.2), minY: -0.2, top: 0.2 };
    const swim = createSwim([fishAt(0, 0)], [open]);
    const fish = swim.swimmers[0]!;
    fish.lastX = 0;
    fish.lastY = 0;
    const room = roomFor(1);
    expect(room).toBeGreaterThan(0.2); // so `tight` really cannot hold it
    const small = createSwim([fishAt(0, 0)], [tight]);
    small.step();
    expect(small.swimmers[0]!.x).toBe(0);
    expect(small.swimmers[0]!.y).toBe(0);
    expect([small.swimmers[0]!.vx, small.swimmers[0]!.vy]).toEqual([0, 0]);
  });
});

describe('which way a fish looks', () => {
  it('turns round smoothly, never faster than TURN_RATE, once it is going the other way', () => {
    const swim = createSwim([fishAt(0, 0)], [open]);
    const fish = swim.swimmers[0]!;
    fish.vx = -fish.cruise;
    fish.vy = 0;
    let last = fish.yaw;
    let yaws = 0;
    for (let i = 0; i < 60; i += 1) {
      swim.step();
      const change = Math.abs(fish.yaw - last);
      expect(change).toBeLessThanOrEqual(TURN_RATE * SWIM_STEP + 1e-9);
      if (change > 0) yaws += 1;
      last = fish.yaw;
    }
    expect(fish.facing).toBe(-1);
    expect(yaws).toBeGreaterThan(3); // a turn over several frames, not a jump
    expect(fish.yaw).toBeCloseTo(Math.PI, 5);
  });

  it('does not flip back and forth for a small wobble in its direction', () => {
    const swim = createSwim([fishAt(0, 0)], [open]);
    const fish = swim.swimmers[0]!;
    fish.vx = 0.01; // barely moving along x: nearly straight up
    fish.vy = fish.cruise;
    fish.facing = 1;
    for (let i = 0; i < 5; i += 1) {
      swim.step();
      expect(fish.facing).toBe(1);
    }
  });

  it('tilts the nose up when climbing and down when diving, never past MAX_PITCH', () => {
    const swim = createSwim([fishAt(0, 0)], [open]);
    const fish = swim.swimmers[0]!;
    fish.vx = 0.1;
    fish.vy = 0.3;
    for (let i = 0; i < 30; i += 1) swim.step();
    expect(fish.pitch).toBeGreaterThan(0.1);
    expect(fish.pitch).toBeLessThanOrEqual(MAX_PITCH + 1e-9);
    fish.vx = 0.1;
    fish.vy = -0.5;
    fish.y = -1;
    for (let i = 0; i < 30; i += 1) swim.step();
    expect(fish.pitch).toBeLessThan(0);
    expect(fish.pitch).toBeGreaterThanOrEqual(-MAX_PITCH - 1e-9);
  });

  it('keeps the fish near its own depth in the tank, front to back', () => {
    const swim = createSwim([fishAt(0, 0, { z: 0.1 })], [open]);
    for (let i = 0; i < 600; i += 1) {
      swim.step();
      expect(Math.abs(swim.swimmers[0]!.z - 0.1)).toBeLessThanOrEqual(0.05 + 1e-9);
    }
  });
});

describe('touching the fish', () => {
  const run = (swim: ReturnType<typeof createSwim>, steps: number) => {
    for (let i = 0; i < steps; i += 1) swim.step();
  };

  it('holds a fish still while it is looked at, and lets it swim again after', () => {
    const swim = createSwim([fishAt(0, 0), fishAt(0.4, 0)], [open]);
    const fish = swim.swimmers[0]!;
    swim.hold(0, true);
    run(swim, 120);
    const { x, y } = fish;
    run(swim, 120);
    expect(Math.hypot(fish.x - x, fish.y - y)).toBeLessThan(0.01);
    swim.hold(0, false);
    run(swim, 120);
    expect(Math.hypot(fish.x - x, fish.y - y)).toBeGreaterThan(0.2);
  });

  it('calls off a trip to the pipes when a fish is held, and starts none', () => {
    const swim = createSwim([fishAt(0, 0)], [open]);
    swim.seek(0, { x: 2, y: 0 });
    swim.hold(0, true);
    expect(swim.swimmers[0]!.state).toBe('swimming');
    expect(swim.swimmers[0]!.target).toBeNull();
    swim.seek(0, { x: 2, y: 0 });
    expect(swim.swimmers[0]!.target).toBeNull();
  });

  it('darts a startled fish the way it is told, faster than usual, then calms down', () => {
    const swim = createSwim([fishAt(0, 0)], [open]);
    const fish = swim.swimmers[0]!;
    swim.startle(0, -3, 0);
    let fastest = 0;
    for (let i = 0; i < 30; i += 1) {
      swim.step();
      fastest = Math.max(fastest, Math.hypot(fish.vx, fish.vy));
    }
    expect(fish.x).toBeLessThan(-0.4);
    expect(fastest).toBeGreaterThan(fish.maxSpeed * 1.5);
    expect(fastest).toBeLessThanOrEqual(fish.maxSpeed * STARTLE_SPEED);
    run(swim, Math.ceil(STARTLE_SECONDS * 60) + 60);
    expect(Math.hypot(fish.vx, fish.vy)).toBeLessThanOrEqual(fish.maxSpeed + 1e-9);
  });

  it('never startles a fish out of the water it is in', () => {
    const swim = createSwim([fishAt(0, 0)], [open]);
    const fish = swim.swimmers[0]!;
    for (const [x, y] of [
      [1, 0],
      [0, 1],
      [-1, 0],
      [0, -1],
    ] as const) {
      for (let burst = 0; burst < 6; burst += 1) {
        swim.startle(0, x, y);
        for (let i = 0; i < 40; i += 1) {
          swim.step();
          expect(clearance(open.outline, fish.x, fish.y)).toBeGreaterThanOrEqual(fish.room - 1e-9);
          expect(fish.y).toBeLessThanOrEqual(fish.highest + 1e-9);
        }
      }
    }
  });

  it('ignores a held fish, and a startle with no direction', () => {
    const swim = createSwim([fishAt(0, 0)], [open]);
    swim.startle(0, 0, 0);
    expect(swim.swimmers[0]!.startled).toBe(0);
    swim.hold(0, true);
    swim.startle(0, 1, 0);
    expect(swim.swimmers[0]!.startled).toBe(0);
  });

  it('takes in a new fish, which swims with the others', () => {
    const swim = createSwim([fishAt(0, 0)], [open]);
    expect(swim.add(fishAt(0, 0))).toBe(1);
    expect(swim.swimmers).toHaveLength(2);
    run(swim, 120);
    const [first, second] = swim.swimmers;
    // They started on top of each other, and have made room.
    expect(Math.hypot(first!.x - second!.x, first!.y - second!.y)).toBeGreaterThan(0.2);
  });
});

// ---------- the real thing: the real letters and the real fish ----------

describe('in the real letters', () => {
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

  const build = (quality: 'high' | 'low') => {
    const tanks = createTanks({ font, lines: ['OLUWASEMILORE'], quality });
    const letters = placementLetters(tanks.letters);
    const placed = placeFish(plan, quality, letters);
    return { letters, placed, swim: createSwim(placed, letters) };
  };

  for (const quality of ['high', 'low'] as const) {
    it(`never lets a single fish out of its letter or above the water (${quality}): 40 simulated seconds`, () => {
      const { letters, placed, swim } = build(quality);
      expect(placed.length).toBeGreaterThan(20);
      for (let i = 0; i < 40 * 60; i += 1) {
        swim.step();
        for (const fish of swim.swimmers) {
          const tank = letters[fish.letter]!;
          const room = clearance(tank.outline, fish.x, fish.y) - fish.room;
          if (room < -1e-9 || fish.y > fish.highest + 1e-9 || fish.y < fish.lowest - 1e-9) {
            throw new Error(
              `a fish escaped at step ${i}: room ${room}, y ${fish.y} (${fish.lowest}..${fish.highest})`,
            );
          }
        }
      }
    }, 120_000);
  }

  it('really swims: most fish travel well along their stroke, not just jiggle on the spot', () => {
    const { swim } = build('high');
    const reach = swim.swimmers.map(() => ({
      minX: Infinity,
      maxX: -Infinity,
      minY: Infinity,
      maxY: -Infinity,
    }));
    for (let i = 0; i < 30 * 60; i += 1) {
      swim.step();
      swim.swimmers.forEach((fish, k) => {
        const r = reach[k]!;
        r.minX = Math.min(r.minX, fish.x);
        r.maxX = Math.max(r.maxX, fish.x);
        r.minY = Math.min(r.minY, fish.y);
        r.maxY = Math.max(r.maxY, fish.y);
      });
    }
    // How far apart the two furthest points of each fish's 30 seconds were.
    const range = reach.map((r) => Math.hypot(r.maxX - r.minX, r.maxY - r.minY));
    const school = range.filter((_, k) => swim.swimmers[k]!.type === 'school');
    expect(school.filter((d) => d > 0.45).length).toBeGreaterThan(school.length * 0.7);
  }, 60_000);

  it('does not leave fish piled on top of each other', () => {
    const { swim } = build('high');
    seconds(swim, 20);
    let pairs = 0;
    let overlapping = 0;
    for (let tank = 0; tank < 20; tank += 1) {
      const here = swim.swimmers.filter((fish) => fish.letter === tank);
      for (let i = 0; i < here.length; i += 1) {
        for (let j = i + 1; j < here.length; j += 1) {
          const a = here[i]!;
          const b = here[j]!;
          pairs += 1;
          const reach = (a.length + b.length) / 2;
          if (Math.hypot(a.x - b.x, (a.y - b.y) * 2) < reach * 0.4) overlapping += 1;
        }
      }
    }
    expect(pairs).toBeGreaterThan(10);
    expect(overlapping / pairs).toBeLessThan(0.15);
  }, 60_000);

  it('keeps the hero slower than every school fish', () => {
    const { swim } = build('high');
    seconds(swim, 10);
    const hero = swim.swimmers.find((fish) => fish.type === 'hero')!;
    const school = swim.swimmers.filter((fish) => fish.type === 'school');
    expect(hero.maxSpeed).toBeLessThan(Math.min(...school.map((fish) => fish.cruise)));
    expect(halfHeightFor(hero.size)).toBeGreaterThan(halfHeightFor(1));
  });
});
