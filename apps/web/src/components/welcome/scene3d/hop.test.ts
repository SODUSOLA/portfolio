import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { PerspectiveCamera } from 'three';
import { FontLoader } from 'three/addons/loaders/FontLoader.js';
import { describe, expect, it } from 'vitest';
import type { SkillCategory } from '@portfolio/shared';
import { clearance } from './containment';
import { placeFish, placementLetters } from './fish';
import { planFish } from './fish-settings';
import {
  EXTRA_CAPACITY,
  HOP_INTERVAL,
  HOP_START,
  SEEK_TIMEOUT,
  createHops,
  dockSpot,
  makePath,
  pointAt,
  tripPath,
  clearWay,
} from './hop';
import { createPurifier } from './purifier';
import { createSwim, SWIM_STEP } from './swim';
import { createTanks } from './tanks';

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

/** The real name, tanks, pipes and fish: everything a hop touches. */
function world(options: { interval?: { min: number; max: number }; startAt?: number } = {}) {
  const tanks = createTanks({ font, lines: ['OLUWASEMILORE'], quality: 'high' });
  const camera = new PerspectiveCamera(45, 1.6, 0.1, 400);
  const purifier = createPurifier({ letters: tanks.letters, quality: 'high', camera });
  const spaces = placementLetters(tanks.letters);
  const placed = placeFish(plan, 'high', spaces);
  const swim = createSwim(placed, spaces);
  const bases = tanks.letters.map((l) => ({ x: l.mesh.position.x, y: l.mesh.position.y }));
  const hops = createHops({ swim, letters: spaces, pipes: purifier.pipes, bases, ...options });
  return { tanks, purifier, spaces, placed, swim, bases, hops };
}

const run = (swim: { step(): void }, seconds: number, each?: () => void) => {
  for (let i = 0; i < Math.round(seconds / SWIM_STEP); i += 1) {
    swim.step();
    each?.();
  }
};

describe('makePath and pointAt', () => {
  const path = makePath([
    { x: 0, y: 0 },
    { x: 0, y: 0 }, // repeated: ignored
    { x: 3, y: 0 },
    { x: 3, y: 4 },
  ]);

  it('measures the path and skips repeated points', () => {
    expect(path.total).toBeCloseTo(7, 9);
    expect(path.xs).toHaveLength(3);
  });

  it('finds points along it, and stays on it past either end', () => {
    expect(pointAt(path, 0)).toEqual({ x: 0, y: 0 });
    expect(pointAt(path, 1.5)).toEqual({ x: 1.5, y: 0 });
    const turn = pointAt(path, 5);
    expect(turn.x).toBeCloseTo(3, 9);
    expect(turn.y).toBeCloseTo(2, 9);
    expect(pointAt(path, 99)).toEqual({ x: 3, y: 4 });
    expect(pointAt(path, -1)).toEqual({ x: 0, y: 0 });
  });
});

describe('dockSpot', () => {
  const { spaces, purifier, placed } = world();
  const size = placed.find((f) => f.type === 'school')!.size;

  it('finds room above the foot of almost every letter, and it is a real spot in the tank', () => {
    let found = 0;
    spaces.forEach((tank, i) => {
      const dock = dockSpot(tank, purifier.pipes[i]!.port, size);
      if (!dock) return;
      found += 1;
      expect(clearance(tank.outline, dock.x, dock.y)).toBeGreaterThanOrEqual(0.2);
      expect(dock.y).toBeGreaterThanOrEqual(purifier.pipes[i]!.port.y);
      expect(dock.y).toBeLessThanOrEqual(tank.top);
    });
    expect(found).toBeGreaterThanOrEqual(11);
  });

  it('finds nothing for a fish too big for the letter', () => {
    expect(dockSpot(spaces[0]!, purifier.pipes[0]!.port, 80)).toBeNull();
  });
});

describe('clearWay', () => {
  const { spaces, purifier, placed } = world();
  const size = placed.find((f) => f.type === 'school')!.size;
  const o = 0; // the first letter of the name is an O
  const dock = dockSpot(spaces[o]!, purifier.pipes[o]!.port, size)!;

  it('is clear from right above the pipe', () => {
    expect(clearWay(spaces[o]!, { x: dock.x, y: dock.y + 0.05 }, dock, size)).toBe(true);
  });

  it('is not clear through the hole of an O: the glass is in between', () => {
    const top = { x: dock.x, y: -dock.y };
    expect(clearWay(spaces[o]!, top, dock, size)).toBe(false);
  });
});

describe('most hops', () => {
  it('get to their pipe in time, even in the tall tanks', () => {
    const { swim, hops } = world();
    let picked = 0;
    let was = false;
    run(swim, 200, () => {
      if (hops.seeking && !was) picked += 1;
      was = hops.seeking;
    });
    expect(picked).toBeGreaterThanOrEqual(12);
    // About seven in eight over long runs; the rest are called off and the fish swims on.
    expect(hops.completed).toBeGreaterThanOrEqual(picked * 0.65);
  });
});

describe('tripPath', () => {
  const { spaces, purifier, bases, placed } = world();
  const size = placed.find((f) => f.type === 'school')!.size;
  const side = (i: number) => ({
    pipe: purifier.pipes[i]!,
    base: bases[i]!,
    dock: dockSpot(spaces[i]!, purifier.pipes[i]!.port, size)!,
  });

  it('runs from one dock, through the collar, down the tube, under the manifold, and up the next', () => {
    const a = side(4);
    const b = side(5);
    const path = tripPath(a, b);
    const manifold = purifier.pipes[0]!.curve.getPoint(0).y;
    const start = pointAt(path, 0);
    const end = pointAt(path, path.total);
    expect(start.x).toBeCloseTo(a.base.x + a.dock.x, 6);
    expect(start.y).toBeCloseTo(a.base.y + a.dock.y, 6);
    expect(end.x).toBeCloseTo(b.base.x + b.dock.x, 6);
    expect(end.y).toBeCloseTo(b.base.y + b.dock.y, 6);
    expect(Math.min(...path.ys)).toBeLessThan(manifold - 0.4);
    // It is at the manifold port of each tube on the way.
    const goesThrough = (x: number) =>
      path.xs.some((px, i) => Math.abs(px - x) < 1e-6 && path.ys[i]! >= manifold - 0.01);
    expect(goesThrough(purifier.pipes[4]!.curve.getPoint(0).x)).toBe(true);
    expect(goesThrough(purifier.pipes[5]!.curve.getPoint(0).x)).toBe(true);
  });

  it('has no jumps: neighbouring samples are close together', () => {
    const path = tripPath(side(0), side(1));
    let last = pointAt(path, 0);
    for (let d = 0.05; d <= path.total; d += 0.05) {
      const here = pointAt(path, d);
      expect(Math.hypot(here.x - last.x, here.y - last.y)).toBeLessThan(0.0501);
      last = here;
    }
  });
});

describe('hopping', () => {
  it('starts after the tanks have filled, and not before', () => {
    const { swim, hops } = world();
    run(swim, HOP_START + HOP_INTERVAL.min - 0.5);
    expect(hops.seeking).toBe(false);
    expect(hops.travelling).toBe(0);
    expect(hops.completed).toBe(0);
  });

  it('picks the next hop a random 5 to 15 seconds after the last was picked', () => {
    const { swim, hops } = world();
    const starts: number[] = [];
    let was = false;
    run(swim, 150, () => {
      if (hops.seeking && !was) starts.push(swim.time);
      was = hops.seeking;
    });
    expect(starts.length).toBeGreaterThanOrEqual(6);
    expect(starts[0]!).toBeGreaterThanOrEqual(HOP_START + HOP_INTERVAL.min - 0.05);
    expect(starts[0]!).toBeLessThanOrEqual(HOP_START + HOP_INTERVAL.max + 3);
    for (let i = 1; i < starts.length; i += 1) {
      expect(starts[i]! - starts[i - 1]!).toBeGreaterThanOrEqual(HOP_INTERVAL.min - 0.05);
    }
  });

  it('moves school fish only between neighbouring letters, and never the hero', () => {
    const { swim, hops, placed } = world({ interval: { min: 0.5, max: 1.5 }, startAt: 0 });
    const hero = swim.swimmers.findIndex((f) => f.type === 'hero');
    const heroLetter = swim.swimmers[hero]!.letter;
    let before = swim.swimmers.map((f) => f.letter);
    run(swim, 120, () => {
      swim.swimmers.forEach((fish, i) => {
        if (fish.letter !== before[i]) expect(Math.abs(fish.letter - before[i]!)).toBe(1);
      });
      before = swim.swimmers.map((f) => f.letter);
    });
    expect(hops.completed).toBeGreaterThanOrEqual(8);
    expect(swim.swimmers[hero]!.letter).toBe(heroLetter);
    expect(swim.swimmers[hero]!.state).toBe('swimming');
    expect(swim.swimmers).toHaveLength(placed.length);
  });

  it('keeps every fish: none lost or doubled, tanks never over capacity, all still inside their letters', () => {
    const { swim, hops, spaces, placed } = world({ interval: { min: 0.5, max: 1.5 }, startAt: 0 });
    const capacity = spaces.map(
      (_t, i) => EXTRA_CAPACITY + placed.filter((f) => f.letter === i).length,
    );
    run(swim, 120, () => {
      const inTanks = swim.swimmers.filter((f) => f.state !== 'travelling');
      expect(inTanks.length + hops.travelling).toBe(placed.length);
      spaces.forEach((_t, i) => {
        const here = inTanks.filter((f) => f.letter === i).length;
        const arriving = hops.active.filter((t) => t.to === i).length;
        expect(here + arriving).toBeLessThanOrEqual(capacity[i]!);
      });
      for (const fish of inTanks) {
        expect(clearance(spaces[fish.letter]!.outline, fish.x, fish.y)).toBeGreaterThanOrEqual(
          fish.room - 1e-6,
        );
        expect(fish.y).toBeLessThanOrEqual(fish.highest + 1e-6);
        expect(fish.y).toBeGreaterThanOrEqual(fish.lowest - 1e-6);
      }
    });
    expect(hops.completed).toBeGreaterThan(5);
  });

  it('makes the pipes bulge along with it, down the one it leaves and up the one it joins', () => {
    // Another try every ten seconds, in case the first fish never reaches its pipe.
    const { swim, hops, purifier } = world({ interval: { min: 10, max: 10 }, startAt: -9.5 });
    const seen: Array<{ pipe: number; at: number; y: number }> = [];
    let trip: (typeof hops.active)[number] | undefined;
    let leftOver: number | undefined;
    run(swim, 60, () => {
      // Only the first trip is followed, from end to end.
      if (leftOver !== undefined) return;
      trip ??= hops.active[0];
      if (hops.completed) leftOver = hops.bulges.length;
      for (const bulge of hops.bulges) {
        const fish = swim.swimmers[hops.active[0]!.index]!;
        expect(bulge.length).toBe(fish.length); // as wide as the fish at its full size
        const pipe = purifier.pipes[bulge.pipe]!;
        // Where the bulge is inside the tube, the fish is right there.
        if (bulge.at > 0.6 && bulge.at < pipe.length - 1.4) {
          const centre = pipe.curve.getPointAt(bulge.at / pipe.length);
          const pose = fish.travel!;
          expect(Math.hypot(pose.x - centre.x, pose.y - centre.y)).toBeLessThan(0.2);
        }
        seen.push({ pipe: bulge.pipe, at: bulge.at, y: fish.travel!.y });
      }
    });
    expect(leftOver).toBe(0); // it arrived, and nothing was left stretched
    const down = seen.filter((b) => b.pipe === trip!.from).map((b) => b.at);
    const up = seen.filter((b) => b.pipe === trip!.to).map((b) => b.at);
    // From the letter's end to the manifold, then from the manifold to the other letter's end.
    expect(down[0]!).toBeGreaterThan(purifier.pipes[trip!.from]!.length - 0.5);
    expect(down.at(-1)!).toBeLessThan(0);
    expect(up[0]!).toBeLessThan(0);
    expect(up.at(-1)!).toBeGreaterThan(purifier.pipes[trip!.to]!.length - 0.5);
    for (let i = 1; i < down.length; i += 1) expect(down[i]!).toBeLessThanOrEqual(down[i - 1]!);
    for (let i = 1; i < up.length; i += 1) expect(up[i]!).toBeGreaterThanOrEqual(up[i - 1]!);
    // It really went down the pipes: far below the letters.
    expect(Math.min(...seen.map((b) => b.y))).toBeLessThan(-4);
  });

  it('lands the fish upright and moving, in the right tank', () => {
    const { swim, hops } = world({ interval: { min: 0.5, max: 1 }, startAt: 0 });
    let landed = 0;
    const known = new Set<number>();
    run(swim, 60, () => {
      for (const { index, to } of hops.active) known.add(index * 100 + to);
      for (const key of known) {
        const fish = swim.swimmers[Math.floor(key / 100)]!;
        if (fish.state === 'swimming' && fish.letter === key % 100) {
          landed += 1;
          expect(Math.hypot(fish.vx, fish.vy)).toBeGreaterThan(0);
          expect(fish.travel).toBeNull();
          known.delete(key);
        }
      }
    });
    expect(landed).toBeGreaterThan(3);
  });

  it('can be stopped: a fish on its way to the pipe goes back to swimming', () => {
    const { swim, hops } = world({ interval: { min: 0.5, max: 1 }, startAt: 0 });
    run(swim, 2);
    expect(hops.seeking).toBe(true);
    const seeker = swim.swimmers.findIndex((f) => f.state === 'seeking');
    hops.stop();
    expect(hops.seeking).toBe(false);
    expect(swim.swimmers[seeker]!.state).toBe('swimming');
    expect(swim.swimmers[seeker]!.target).toBeNull();
    run(swim, 30);
    expect(hops.seeking).toBe(false);
  });

  it('calls a hop off if the fish cannot get to its pipe in time', () => {
    const { swim, hops } = world({ interval: { min: 100, max: 100 }, startAt: -99.5 });
    // Stop the moment the hop is picked: a fish already by its pipe gets there almost at once.
    for (let i = 0; i < 600 && !hops.seeking; i += 1) swim.step();
    expect(hops.seeking).toBe(true);
    const seeker = swim.swimmers.findIndex((f) => f.state === 'seeking');
    // Hold the fish where it is, so it can never arrive.
    const fish = swim.swimmers[seeker]!;
    const { x, y } = fish;
    fish.target = { x: x + 5, y: y + 5 };
    run(swim, SEEK_TIMEOUT + 2, () => {
      fish.x = fish.lastX = x;
      fish.y = fish.lastY = y;
    });
    expect(hops.seeking).toBe(false);
    expect(fish.state).toBe('swimming');
    expect(hops.completed).toBe(0);
  });

  it('waits in the pipe while another fish is where it will come out, then comes out anyway', () => {
    // Another try every ten seconds, in case the first fish never reaches its pipe.
    const { swim, hops, spaces, purifier } = world({
      interval: { min: 10, max: 10 },
      startAt: -9.5,
    });
    let first: (typeof hops.active)[number] | undefined;
    let blocker: number | undefined;
    let waited = 0;
    let was = '';
    run(swim, 60, () => {
      // Only the first fish that gets into the pipes is held up.
      first ??= hops.active[0];
      const trip = first;
      if (!trip || !hops.active.some((now) => now.index === trip.index && now.to === trip.to))
        return;
      if (blocker === undefined) {
        // Park another fish right on the spot where this one will come out.
        blocker = swim.swimmers.findIndex((f) => f.state === 'swimming' && f.letter === trip.to);
      }
      const other = swim.swimmers[blocker]!;
      const port = purifier.pipes[trip.to]!.port;
      const dock = dockSpot(spaces[trip.to]!, port, other.size)!;
      other.x = other.lastX = dock.x;
      other.y = other.lastY = dock.y;
      other.vx = other.vy = 0;
      const pose = swim.swimmers[trip.index]!.travel!;
      const now = `${pose.x},${pose.y}`;
      if (now === was) waited += SWIM_STEP;
      was = now;
    });
    expect(hops.completed).toBeGreaterThanOrEqual(1);
    expect(waited).toBeGreaterThan(1.2); // it waited about HOLD_SECONDS, then carried on
  });
});
