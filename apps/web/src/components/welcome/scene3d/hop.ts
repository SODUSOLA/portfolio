import type { CatmullRomCurve3 } from 'three';
import { clearance } from './containment';
import { BODY_SHIFT, roomFor, type PlacementLetter } from './fish-size';
import { seededRandom } from './ocean';
import { TUBE_TUCK, type Point2 } from './pipes';
import { bulgeReach, type Bulge } from './swell';
import { SWIM_STEP, TURN_RATE, bandFor, type Swim, type Swimmer, type TravelPose } from './swim';

/**
 * Letter hopping (Amendment 4, module 8): now and then a fish leaves its tank by the pipe and
 * joins a neighbouring letter ("data moving between systems").
 *
 * It goes in stages, all inside the swim simulation's fixed steps (so it behaves the same at any
 * frame rate):
 *  1. A timer (a random 5 to 15 seconds apart) picks one school fish and a neighbouring letter.
 *  2. The fish steers to a spot just above the foot of its letter (`seeking`), where the pipe is.
 *     If it has not got there in `SEEK_TIMEOUT` seconds, the hop is called off.
 *  3. It dives into the metal collar and follows the tube down, dips into the manifold and comes
 *     up the neighbour's tube. It keeps its full size: the collar and the glass stretch round it
 *     (`bulges`, drawn by `swell.ts`). The path is the two pipes' own curves.
 *  4. It climbs out of the neighbour's collar into the water and becomes part of that tank's
 *     school (`land`).
 *
 * Plain numbers only, like `swim.ts`, so it is easy to test and does not care how the fish are
 * drawn: the picture reads each travelling fish's `travel` pose.
 */

/** Seconds between hops: a random time in this range. */
export const HOP_INTERVAL = { min: 5, max: 15 } as const;
/** The first hop is counted from this moment (seconds of swimming), after the tanks have filled. */
export const HOP_START = 2.5;
/** If no fish and neighbour can be found, try again after this long. */
const RETRY_SECONDS = 1;
/** How fast a fish travels along the pipes, in scene units per second. */
export const TRAVEL_SPEED = 6;
/** A tank may hold this many more fish than it started with, so none ends up crammed. */
export const EXTRA_CAPACITY = 3;
/** How long a fish gets to reach the foot of its letter before the hop is called off. */
export const SEEK_TIMEOUT = 8;
/** The fish has reached the pipe when it is this close to the spot above the foot. */
const ARRIVE_RADIUS = 0.12;
/** At most this many fish are in the pipes at once. */
const MAX_TRAVELLERS = 2;
/** If the spot where it will come out is taken, a fish waits in the pipe for up to this long. */
const HOLD_SECONDS = 1.5;
/** It waits this far short of the letter's foot, so its nose stays below the water. */
const HOLD_DEPTH = 0.45;
/** The fish dips this far below the top of the manifold, where the machine hides it. */
const MANIFOLD_DIP = 0.45;
/** Over this much of the path at either end, the fish eases between its own spot and the path. */
const BLEND = 1.2;
const PITCH_FOLLOW = 14;
/** How far to look along the path either side of the fish to find which way it is heading. */
const LOOK = 0.06;
const SAMPLES = 60;

export interface HopPipe {
  /** Where the tube meets its letter, in the letter's own space. */
  readonly port: Point2;
  /** The tube's path in the tanks' group space, from the manifold to the letter. */
  readonly curve: CatmullRomCurve3;
}

export interface HopOptions {
  swim: Swim;
  letters: readonly PlacementLetter[];
  /** One tube per letter, in the same order as `letters`. */
  pipes: readonly HopPipe[];
  /** Where each letter stands, in group space (the tubes are laid out from these). */
  bases: readonly Point2[];
  seed?: number;
  /** When the first hop is counted from, and the gap between hops. */
  startAt?: number;
  interval?: { min: number; max: number };
}

export interface Hops {
  /** How many fish have arrived in a new tank so far. */
  readonly completed: number;
  /** How many fish are in the pipes now. */
  readonly travelling: number;
  /** Is a fish on its way to the foot of its letter? */
  readonly seeking: boolean;
  /** The fish in the pipes now: which fish, and between which letters. */
  readonly active: ReadonlyArray<{ index: number; from: number; to: number }>;
  /** Where the pipes have to stretch for the fish in them now. */
  readonly bulges: readonly Bulge[];
  /** Stop hopping (travellers finish their trip). */
  stop(): void;
}

const smooth = (t: number) => {
  const x = Math.min(Math.max(t, 0), 1);
  return x * x * (3 - 2 * x);
};

// ---------- a path to follow ----------

export interface Path {
  readonly xs: readonly number[];
  readonly ys: readonly number[];
  /** Distance along the path of each point. */
  readonly at: readonly number[];
  readonly total: number;
}

export function makePath(points: readonly Point2[]): Path {
  const xs: number[] = [];
  const ys: number[] = [];
  const at: number[] = [];
  for (const p of points) {
    if (xs.length) {
      const d = Math.hypot(p.x - xs[xs.length - 1]!, p.y - ys[ys.length - 1]!);
      if (d < 1e-6) continue; // the same point twice: skip it
      at.push(at[at.length - 1]! + d);
    } else {
      at.push(0);
    }
    xs.push(p.x);
    ys.push(p.y);
  }
  return { xs, ys, at, total: at[at.length - 1] ?? 0 };
}

/** The point `distance` along the path (kept on it). */
export function pointAt(path: Path, distance: number): Point2 {
  const d = Math.min(Math.max(distance, 0), path.total);
  let i = 1;
  while (i < path.at.length - 1 && path.at[i]! < d) i += 1;
  const before = path.at[i - 1]!;
  const span = path.at[i]! - before;
  const t = span > 0 ? (d - before) / span : 0;
  return {
    x: path.xs[i - 1]! + (path.xs[i]! - path.xs[i - 1]!) * t,
    y: path.ys[i - 1]! + (path.ys[i]! - path.ys[i - 1]!) * t,
  };
}

/** The path a fish takes from one letter's foot, through the manifold, to another's. */
export function tripPath(
  from: { pipe: HopPipe; base: Point2; dock: Point2 },
  to: { pipe: HopPipe; base: Point2; dock: Point2 },
  dip = MANIFOLD_DIP,
): Path {
  const group = (base: Point2, p: Point2) => ({ x: base.x + p.x, y: base.y + p.y });
  const down = from.pipe.curve.getSpacedPoints(SAMPLES).reverse();
  const up = to.pipe.curve.getSpacedPoints(SAMPLES);
  const manifoldY = Math.min(down[down.length - 1]!.y, up[0]!.y);
  return makePath([
    group(from.base, from.dock),
    group(from.base, from.pipe.port),
    ...down,
    { x: down[down.length - 1]!.x, y: manifoldY - dip },
    { x: up[0]!.x, y: manifoldY - dip },
    ...up,
    group(to.base, to.pipe.port),
    group(to.base, to.dock),
  ]);
}

/**
 * The spot just above the foot of a letter where a fish of this size goes into its pipe and comes
 * out of it: the first height above the foot with room for the fish (leaning a little to either
 * side, since the foot of a slanted letter is narrow). `null` if the letter has no such spot.
 */
export function dockSpot(tank: PlacementLetter, port: Point2, size: number): Point2 | null {
  const room = roomFor(size) + 0.01;
  const { lowest, highest } = bandFor(tank, size);
  for (let up = 0; up <= 1.5; up += 0.02) {
    const y = port.y + up;
    if (y < lowest) continue;
    if (y > highest) break;
    let found: Point2 | null = null;
    let nearest = Infinity;
    for (let lean = 0; lean <= 0.6; lean += 0.05) {
      for (const side of lean === 0 ? [1] : [1, -1]) {
        const x = port.x + side * lean;
        if (lean < nearest && clearance(tank.outline, x, y) >= room) {
          found = { x, y };
          nearest = lean;
        }
      }
    }
    if (found) return found;
  }
  return null;
}

/** How closely the way to the pipe is checked for glass in between, in scene units. */
const WAY_STEP = 0.1;

/**
 * Can a fish swim straight from here to there without meeting the glass? The tanks are tall, and a
 * fish with a wall between it and its pipe (the other side of a U or an O) mostly never gets there.
 */
export function clearWay(tank: PlacementLetter, from: Point2, to: Point2, size: number): boolean {
  const room = roomFor(size) - 0.02;
  const steps = Math.max(1, Math.ceil(Math.hypot(to.x - from.x, to.y - from.y) / WAY_STEP));
  for (let i = 1; i <= steps; i += 1) {
    const t = i / steps;
    if (clearance(tank.outline, from.x + (to.x - from.x) * t, from.y + (to.y - from.y) * t) < room)
      return false;
  }
  return true;
}

// ---------- the hops ----------

interface Trip {
  index: number;
  from: number;
  to: number;
  path: Path;
  distance: number;
  /** How far along the path the foot of each letter is (where its collar hangs). */
  collarIn: number;
  collarOut: number;
  /** Where the fish was, relative to the spot it was heading for. */
  slip: Point2;
  zStart: number;
  targetYaw: number;
  held: number;
  released: boolean;
  dock: Point2;
}

export function createHops({
  swim,
  letters,
  pipes,
  bases,
  seed = 20261204,
  startAt = HOP_START,
  interval = HOP_INTERVAL,
}: HopOptions): Hops {
  const random = seededRandom(seed);
  const swimmers = swim.swimmers;
  const gap = () => interval.min + random() * (interval.max - interval.min);

  const capacity = letters.map(() => EXTRA_CAPACITY);
  for (const fish of swimmers) capacity[fish.letter] = capacity[fish.letter]! + 1;

  // The spot above each foot where a fish of each size goes into a pipe and comes out of one.
  const docks = new Map<string, Point2 | null>();
  function dockFor(letter: number, size: number): Point2 | null {
    const key = `${letter}:${size}`;
    if (!docks.has(key)) docks.set(key, dockSpot(letters[letter]!, pipes[letter]!.port, size));
    return docks.get(key)!;
  }

  const trips: Trip[] = [];
  let pending: { index: number; from: number; to: number; deadline: number } | null = null;
  let nextAt = startAt + gap();
  let completed = 0;
  let stopped = false;

  /** Fish in a tank now, or on their way into it. */
  function populationOf(letter: number) {
    let count = 0;
    for (const fish of swimmers)
      if (fish.letter === letter && fish.state !== 'travelling') count += 1;
    for (const trip of trips) if (trip.to === letter) count += 1;
    return count;
  }

  /**
   * Picks a school fish and a neighbouring letter, and sends the fish towards its pipe. Fish with a
   * clear way down to the pipe are preferred.
   */
  function beginSeek(): boolean {
    const options: Array<{ index: number; from: number; to: number }> = [];
    swimmers.forEach((fish, index) => {
      if (fish.type !== 'school' || fish.state !== 'swimming' || fish.held) return;
      if (!dockFor(fish.letter, fish.size) || populationOf(fish.letter) < 2) return;
      for (const to of [fish.letter - 1, fish.letter + 1]) {
        if (to < 0 || to >= letters.length) continue;
        if (!dockFor(to, fish.size) || populationOf(to) >= capacity[to]!) continue;
        options.push({ index, from: fish.letter, to });
      }
    });
    if (!options.length) return false;
    const clear = options.filter(({ index, from }) => {
      const fish = swimmers[index]!;
      return clearWay(letters[from]!, fish, dockFor(from, fish.size)!, fish.size);
    });
    const from = clear.length ? clear : options;
    const pick = from[Math.floor(random() * from.length)]!;
    const fish = swimmers[pick.index]!;
    swim.seek(pick.index, dockFor(pick.from, fish.size));
    pending = { ...pick, deadline: swim.time + SEEK_TIMEOUT };
    return true;
  }

  function startTrip(index: number, from: number, to: number) {
    const fish = swimmers[index]!;
    const dockFrom = dockFor(from, fish.size)!;
    const dockTo = dockFor(to, fish.size)!;
    const path = tripPath(
      { pipe: pipes[from]!, base: bases[from]!, dock: dockFrom },
      { pipe: pipes[to]!, base: bases[to]!, dock: dockTo },
    );
    const collarIn = Math.hypot(pipes[from]!.port.x - dockFrom.x, pipes[from]!.port.y - dockFrom.y);
    const collarOut =
      path.total - Math.hypot(pipes[to]!.port.x - dockTo.x, pipes[to]!.port.y - dockTo.y);
    const trip: Trip = {
      index,
      from,
      to,
      path,
      distance: 0,
      collarIn,
      collarOut,
      slip: { x: fish.x - dockFrom.x, y: fish.y - dockFrom.y },
      zStart: fish.z,
      targetYaw: Math.cos(fish.yaw) >= 0 ? 0 : Math.PI,
      held: 0,
      released: false,
      dock: dockTo,
    };
    const pose: TravelPose = {
      x: 0,
      y: 0,
      z: fish.z,
      yaw: fish.yaw,
      pitch: fish.pitch,
    };
    swim.depart(index, pose);
    trips.push(trip);
    placePose(trip, fish, pose, 0);
  }

  /** Is another fish in the way of where this one will come out? */
  function exitBlocked(trip: Trip, fish: Swimmer): boolean {
    return swimmers.some((other) => {
      if (other === fish || other.letter !== trip.to || other.state === 'travelling') return false;
      return (
        Math.hypot(other.x - trip.dock.x, other.y - trip.dock.y) <
        (fish.length + other.length) * 0.5
      );
    });
  }

  /**
   * The bulge a travelling fish makes in the pipe it is leaving, and in the one it is joining (only
   * where it is near enough to touch that pipe).
   */
  function bulgesOf(trip: Trip): Bulge[] {
    const { length } = swimmers[trip.index]!;
    // The wide part of a fish is its logo, a little ahead of the point that travels the path.
    const logo = trip.distance + BODY_SHIFT * length;
    const leaving = pipes[trip.from]!.curve.getLength();
    const joining = pipes[trip.to]!.curve.getLength();
    // Each tube ends `TUBE_TUCK` below its letter's foot; distances along it count from the manifold.
    const both: Array<[number, number, number]> = [
      [trip.from, leaving - (logo - trip.collarIn - TUBE_TUCK), leaving],
      [trip.to, joining - (trip.collarOut - TUBE_TUCK - logo), joining],
    ];
    const reach = bulgeReach(length);
    return both
      .filter(([, at, end]) => at > -reach && at < end + reach)
      .map(([pipe, at]) => ({ pipe, at, length }));
  }

  /** Works out where the travelling fish is and which way it faces. */
  function placePose(trip: Trip, fish: Swimmer, pose: TravelPose, dt: number) {
    const { path, distance } = trip;
    const here = pointAt(path, distance);
    const wFrom = 1 - smooth(distance / BLEND);
    const wTo = smooth((distance - (path.total - BLEND)) / BLEND);
    pose.x = here.x + trip.slip.x * wFrom;
    pose.y = here.y + trip.slip.y * wFrom;
    pose.z = trip.zStart * wFrom + fish.zHome * wTo;

    // Nose first, along the path. Turning round (left to right) is eased, like in the tank.
    const behind = pointAt(path, distance - LOOK);
    const ahead = pointAt(path, distance + LOOK);
    const tx = ahead.x - behind.x;
    const ty = ahead.y - behind.y;
    const heading = Math.hypot(tx, ty);
    if (heading > 1e-6) {
      if (Math.abs(tx) > 0.25 * heading) trip.targetYaw = tx > 0 ? 0 : Math.PI;
      const targetPitch = Math.atan2(ty, Math.max(Math.abs(tx), 1e-3));
      pose.pitch += (targetPitch - pose.pitch) * Math.min(1, PITCH_FOLLOW * dt || 1);
    }
    const turn = trip.targetYaw - pose.yaw;
    pose.yaw += dt ? Math.max(-TURN_RATE * dt, Math.min(TURN_RATE * dt, turn)) : turn;
  }

  function advanceTrips() {
    for (let i = trips.length - 1; i >= 0; i -= 1) {
      const trip = trips[i]!;
      const fish = swimmers[trip.index]!;
      const pose = fish.travel!;
      const holdAt = trip.collarOut - HOLD_DEPTH;

      // Wait, short of the foot, while another fish is where this one will come out.
      let moving = true;
      if (!trip.released && trip.distance >= holdAt) {
        if (exitBlocked(trip, fish) && trip.held < HOLD_SECONDS) {
          trip.held += SWIM_STEP;
          moving = false;
        } else {
          trip.released = true;
        }
      }
      if (moving)
        trip.distance = Math.min(trip.distance + TRAVEL_SPEED * SWIM_STEP, trip.path.total);
      placePose(trip, fish, pose, SWIM_STEP);

      if (trip.distance >= trip.path.total) {
        // Out of the foot, nose first: the way it is facing, at cruising speed. The school takes over.
        const nx = Math.cos(pose.yaw) * Math.cos(pose.pitch);
        const ny = Math.sin(pose.pitch);
        const heading = Math.hypot(nx, ny);
        swim.land(trip.index, {
          letter: trip.to,
          x: trip.dock.x,
          y: trip.dock.y,
          vx: heading > 1e-3 ? (nx / heading) * fish.cruise : 0,
          vy: heading > 1e-3 ? (ny / heading) * fish.cruise : fish.cruise,
          yaw: pose.yaw,
          pitch: pose.pitch,
        });
        trips.splice(i, 1);
        completed += 1;
      }
    }
  }

  const stopListening = swim.onStep(() => {
    advanceTrips();
    if (pending) {
      const fish = swimmers[pending.index]!;
      const target = fish.target;
      if (!target) {
        pending = null;
      } else if (Math.hypot(target.x - fish.x, target.y - fish.y) < ARRIVE_RADIUS) {
        const { index, from, to } = pending;
        pending = null;
        swim.seek(index, null);
        startTrip(index, from, to);
      } else if (swim.time > pending.deadline) {
        swim.seek(pending.index, null); // it could not get there: it carries on as before
        pending = null;
      }
    }
    if (!stopped && !pending && trips.length < MAX_TRAVELLERS && swim.time >= nextAt) {
      nextAt = swim.time + (beginSeek() ? gap() : RETRY_SECONDS);
    }
  });

  return {
    get completed() {
      return completed;
    },
    get travelling() {
      return trips.length;
    },
    get seeking() {
      return pending !== null;
    },
    get active() {
      return trips.map(({ index, from, to }) => ({ index, from, to }));
    },
    get bulges() {
      return trips.flatMap(bulgesOf);
    },
    stop() {
      stopped = true;
      if (pending) {
        swim.seek(pending.index, null);
        pending = null;
      }
      if (!trips.length) stopListening();
    },
  };
}
