import { clearance, clearanceGradient } from './containment';
import type { PlacedFish } from './fish';
import {
  FISH_Z_RANGE,
  MARGIN,
  halfHeightFor,
  lengthFor,
  roomFor,
  type PlacementLetter,
} from './fish-size';
import { seededRandom } from './ocean';

/**
 * How the fish swim (Amendment 4, module 6): flocking rules, a gentle wander and a wall that
 * cannot be crossed. Plain numbers, no three.js, so it is easy to test and does not care how the
 * fish are drawn.
 *
 * Each fish reacts only to the fish in its own tank:
 *  - separation: keep a fish-length apart;
 *  - alignment: swim the way the neighbours swim;
 *  - cohesion: drift towards the neighbours' middle;
 *  - walls: steer away from the glass and the waterline;
 *  - wander: a small random turn, so nothing ever looks like a loop.
 * The hero is slow and does not flock; the others give it room.
 *
 * The visitor can touch them (module 11): a swimmer being looked at is held still (`hold`), one
 * that is startled darts away (`startle`), and new ones can join a tank (`add`).
 *
 * Steering is soft, but containment is not: after every step a fish that is too close to a wall
 * (or above the waterline) is pushed back to where it fits, and loses the speed that was taking it
 * into the wall. If even that fails it goes back to where it was a step ago, which was always
 * valid. So a fish is never outside its letter.
 */

/** The simulation advances in steps of this many seconds, whatever the frame rate. */
export const SWIM_STEP = 1 / 60;
/** After a long pause (a hidden tab) it does not try to catch up on more than this. */
export const MAX_ADVANCE = 0.1;
const SEED = 20261203;

/** Cruising speed, in fish-lengths per second. */
export const CRUISE = { school: 1.1, hero: 0.35, rare: 0.8 } as const;
/** The fastest and slowest a fish goes, compared with its cruising speed. */
export const MAX_SPEED_FACTOR = 1.8;
export const MIN_SPEED_FACTOR = 0.5;
/** How far a fish "sees" its neighbours, in scene units. */
export const PERCEPTION = 1.5;
/**
 * Within this much room of a wall the fish starts to steer away from it. The corridors a fish can
 * swim in are only about a quarter of a unit wide, so this has to be small.
 */
export const AVOID = 0.1;

/** How hard a fish heading for a pipe steers towards it, and how fast it wants to go (per unit away). */
const SEEK_GAIN = 6;
const SEEK_EASE = 2.5;

/** How quickly a held swimmer comes to a stop (per second). */
const HOLD_BRAKE = 8;
/** A startled swimmer darts for this long... */
export const STARTLE_SECONDS = 0.7;
/** ...pushed this hard at first (scene units per second, per second)... */
const STARTLE_PUSH = 22;
/** ...and may go this many times faster than usual, easing back as it calms down. */
export const STARTLE_SPEED = 3;

/** The lowest and highest the middle of a fish of this size may be in a tank: floor and waterline. */
export function bandFor(tank: PlacementLetter, size: number): { lowest: number; highest: number } {
  const halfHeight = halfHeightFor(size);
  return { lowest: tank.minY + halfHeight + MARGIN, highest: tank.top - halfHeight - MARGIN };
}

/** Strengths of each rule (scene units per second, per second). */
const WEIGHT = {
  separation: 3.5,
  alignment: 1.0,
  cohesion: 0.7,
  wander: 1.2,
  cruise: 2,
} as const;
/**
 * Walls take away only the speed that is carrying a fish into them, so it slides along (this many
 * times per second), and push very gently towards the middle of the corridor.
 */
const WALL_TURN = 12;
const WALL_CENTRE = 0.6;
/** How fast a fish turns round to face the way it is going, in radians per second. */
export const TURN_RATE = 9;
/** How far a fish tilts its nose up or down, at most (radians), and how quickly it follows. */
export const MAX_PITCH = 0.5;
const PITCH_FOLLOW = 6;

/** Where a fish is while it travels through the pipes: in the tanks' group space, not a tank's. */
export interface TravelPose {
  x: number;
  y: number;
  z: number;
  yaw: number;
  pitch: number;
}

/**
 * - `swimming`: flocking in its tank.
 * - `seeking`: heading for `target` (the way into a pipe), still held inside its tank.
 * - `travelling`: in the pipes, drawn from `travel`; the tank's rules do not apply to it.
 */
export type SwimState = 'swimming' | 'seeking' | 'travelling';

export interface Swimmer {
  readonly type: PlacedFish['type'];
  readonly size: number;
  readonly length: number;
  /** How far from the glass outline the middle of this fish has to stay. */
  readonly room: number;
  /** The lowest and highest the middle of this fish may be (the tank floor and the waterline). */
  lowest: number;
  highest: number;
  readonly cruise: number;
  readonly maxSpeed: number;
  readonly minSpeed: number;
  readonly phase: number;
  /** Where it is, in its tank's own space. */
  letter: number;
  x: number;
  y: number;
  z: number;
  vx: number;
  vy: number;
  /** A slowly changing random push, so the wander has some memory. */
  wanderX: number;
  wanderY: number;
  /** The way the nose points: 1 right, -1 left. Flips when the fish has clearly turned round. */
  facing: 1 | -1;
  /** Turn about the vertical axis (0 facing right, PI facing left), eased towards `facing`. */
  yaw: number;
  /** Nose up (+) or down (-), eased towards the way the fish is moving. */
  pitch: number;
  readonly zHome: number;
  state: SwimState;
  /** True while the visitor is looking at it: it stays where it is. */
  held: boolean;
  /** Which way a startled fish is darting (a unit vector), and for how many more seconds. */
  startleX: number;
  startleY: number;
  startled: number;
  /** Where a seeking fish is heading, in its tank's own space. */
  target: { x: number; y: number } | null;
  travel: TravelPose | null;
  lastX: number;
  lastY: number;
  readonly random: () => number;
}

export interface Swim {
  readonly swimmers: readonly Swimmer[];
  /** Seconds of simulated time so far. */
  readonly time: number;
  /** One fixed step of `SWIM_STEP` seconds. */
  step(): void;
  /** Move on by `seconds`: as many fixed steps as fit, with the remainder kept for next time. */
  advance(seconds: number): void;
  /** Run `callback` at the end of every fixed step. Returns a function that stops it. */
  onStep(callback: () => void): () => void;
  /** Put one more fish into its tank, at a spot where it fits. Returns its index. */
  add(fish: PlacedFish): number;
  /** Keep a fish still (or let it go again). Holding it calls off any trip it was about to make. */
  hold(index: number, held: boolean): void;
  /** Make a fish dart off in a direction (any length; zero does nothing). */
  startle(index: number, x: number, y: number): void;
  /** Send a fish towards a spot in its tank (or, with `null`, back to normal swimming). */
  seek(index: number, target: { x: number; y: number } | null): void;
  /** Take a fish out of its tank: it stops flocking, and the others stop seeing it. */
  depart(index: number, pose: TravelPose): void;
  /** Put a travelling fish into a tank, at a spot where it fits, moving the way given. */
  land(
    index: number,
    arrival: {
      letter: number;
      x: number;
      y: number;
      vx: number;
      vy: number;
      yaw: number;
      pitch: number;
    },
  ): void;
}

export function createSwim(
  placed: readonly PlacedFish[],
  letters: readonly PlacementLetter[],
  seed = SEED,
): Swim {
  function swimmerFor(fish: PlacedFish, index: number): Swimmer {
    const random = seededRandom(seed + index * 7919);
    const length = lengthFor(fish.size);
    const tank = letters[fish.letter]!;
    const band = bandFor(tank, fish.size);
    const cruise = length * CRUISE[fish.type];
    // Start going the way the fish already faces, at a slight angle.
    const angle = (random() - 0.5) * 1.2;
    return {
      type: fish.type,
      size: fish.size,
      length,
      room: roomFor(fish.size),
      lowest: band.lowest,
      highest: band.highest,
      cruise,
      maxSpeed: cruise * MAX_SPEED_FACTOR,
      minSpeed: cruise * MIN_SPEED_FACTOR,
      phase: fish.phase,
      letter: fish.letter,
      x: fish.x,
      y: fish.y,
      z: fish.z,
      vx: fish.facing * Math.cos(angle) * cruise,
      vy: Math.sin(angle) * cruise,
      wanderX: 0,
      wanderY: 0,
      facing: fish.facing,
      yaw: fish.facing === 1 ? 0 : Math.PI,
      pitch: 0,
      zHome: fish.z,
      state: 'swimming',
      held: false,
      startleX: 0,
      startleY: 0,
      startled: 0,
      target: null,
      travel: null,
      lastX: fish.x,
      lastY: fish.y,
      random,
    };
  }
  const swimmers: Swimmer[] = placed.map(swimmerFor);

  /** Who is in which tank. Kept as lists so a fish only looks at its own tank. */
  const inTank: number[][] = letters.map(() => []);
  swimmers.forEach((fish, index) => inTank[fish.letter]!.push(index));

  const stepCallbacks = new Set<() => void>();
  let time = 0;
  let owed = 0; // seconds that have not yet made a whole step

  /** Is the fish somewhere it fits: in the water, with room all round? */
  function fits(fish: Swimmer, tank: PlacementLetter): boolean {
    return (
      fish.y >= fish.lowest - 1e-9 &&
      fish.y <= fish.highest + 1e-9 &&
      clearance(tank.outline, fish.x, fish.y) - fish.room >= -1e-9
    );
  }

  function contain(fish: Swimmer, tank: PlacementLetter) {
    for (let attempt = 0; attempt < 4; attempt += 1) {
      if (fish.y > fish.highest) {
        fish.y = fish.highest;
        if (fish.vy > 0) fish.vy = 0;
      } else if (fish.y < fish.lowest) {
        fish.y = fish.lowest;
        if (fish.vy < 0) fish.vy = 0;
      }
      const short = fish.room - clearance(tank.outline, fish.x, fish.y);
      if (short <= 1e-9) break;
      const away = clearanceGradient(tank.outline, fish.x, fish.y);
      if (away.x === 0 && away.y === 0) break;
      // Back out to where it fits, and lose the speed that was carrying it into the wall (it slides).
      fish.x += away.x * (short + 1e-3);
      fish.y += away.y * (short + 1e-3);
      const into = fish.vx * away.x + fish.vy * away.y;
      if (into < 0) {
        fish.vx -= into * away.x;
        fish.vy -= into * away.y;
      }
    }
    if (fits(fish, tank)) {
      fish.lastX = fish.x;
      fish.lastY = fish.y;
    } else {
      // Nowhere better found: go back to where it was a step ago, which fitted, and stop.
      fish.x = fish.lastX;
      fish.y = fish.lastY;
      fish.vx = 0;
      fish.vy = 0;
    }
  }

  function step() {
    const dt = SWIM_STEP;
    // Everyone decides from where everyone is now, then everyone moves.
    const accX = new Array<number>(swimmers.length).fill(0);
    const accY = new Array<number>(swimmers.length).fill(0);

    swimmers.forEach((fish, index) => {
      if (fish.state === 'travelling') return;
      const tank = letters[fish.letter]!;
      const hero = fish.type === 'hero';
      // A slower fish steers more gently: its rules count in proportion to its cruising speed.
      const agility = fish.cruise / (lengthFor(1) * CRUISE.school);

      let sepX = 0;
      let sepY = 0;
      let aliX = 0;
      let aliY = 0;
      let cohX = 0;
      let cohY = 0;
      let flock = 0;
      for (const other of inTank[fish.letter]!) {
        if (other === index) continue;
        const mate = swimmers[other]!;
        const dx = mate.x - fish.x;
        const dy = mate.y - fish.y;
        const distance = Math.hypot(dx, dy);
        const reach = (fish.length + mate.length) * 0.75;
        if (distance < reach) {
          // Closer means a harder push. Fish on top of each other get an arbitrary shove apart.
          const push = 1 - distance / reach;
          const give = mate.type === 'hero' ? 1.5 : hero ? 0.4 : 1;
          const ux = distance > 1e-6 ? dx / distance : Math.cos(index);
          const uy = distance > 1e-6 ? dy / distance : Math.sin(index);
          sepX -= ux * push * give;
          sepY -= uy * push * give;
        }
        if (!hero && mate.type !== 'hero' && distance < PERCEPTION) {
          aliX += mate.vx;
          aliY += mate.vy;
          cohX += dx;
          cohY += dy;
          flock += 1;
        }
      }

      let ax = sepX * WEIGHT.separation;
      let ay = sepY * WEIGHT.separation;
      if (fish.held) {
        // Being looked at: it comes to rest, whatever the others are doing.
        accX[index] = -fish.vx * HOLD_BRAKE;
        accY[index] = -fish.vy * HOLD_BRAKE;
        return;
      }
      if (fish.target) {
        // Heading for the way into a pipe: ease towards the spot, slowing as it gets there. Only the
        // others' personal space and the walls still count.
        const dx = fish.target.x - fish.x;
        const dy = fish.target.y - fish.y;
        const distance = Math.hypot(dx, dy);
        const want = Math.min(fish.maxSpeed, Math.max(fish.minSpeed, distance * SEEK_EASE));
        const scale = distance > 1e-6 ? want / distance : 0;
        ax += (dx * scale - fish.vx) * SEEK_GAIN;
        ay += (dy * scale - fish.vy) * SEEK_GAIN;
      } else {
        if (flock) {
          ax += (aliX / flock - fish.vx) * WEIGHT.alignment;
          ay += (aliY / flock - fish.vy) * WEIGHT.alignment;
          ax += (cohX / flock / PERCEPTION) * WEIGHT.cohesion;
          ay += (cohY / flock / PERCEPTION) * WEIGHT.cohesion;
        }

        // Wander: a random push that changes slowly and fades.
        fish.wanderX += (fish.random() - 0.5) * 8 * dt - fish.wanderX * 1.5 * dt;
        fish.wanderY += (fish.random() - 0.5) * 8 * dt - fish.wanderY * 1.5 * dt;
        ax += fish.wanderX * WEIGHT.wander;
        ay += fish.wanderY * WEIGHT.wander;

        // Keep moving: ease the speed back towards cruising, along the way it is already going.
        const speed = Math.hypot(fish.vx, fish.vy);
        if (speed > 1e-6) {
          const gain = (fish.cruise - speed) * WEIGHT.cruise;
          ax += (fish.vx / speed) * gain;
          ay += (fish.vy / speed) * gain;
        } else {
          ax += fish.facing * fish.cruise;
        }
      }
      ax *= agility;
      ay *= agility;

      // Walls: once near the glass or the waterline, lose the speed that points into it and lean
      // gently away. What is left is the speed along the wall, so a fish follows a stroke.
      const room = clearance(tank.outline, fish.x, fish.y) - fish.room;
      if (room < AVOID) {
        const away = clearanceGradient(tank.outline, fish.x, fish.y);
        const near = Math.min((AVOID - room) / AVOID, 1.5);
        const into = fish.vx * away.x + fish.vy * away.y;
        const turn = into < 0 ? -into * WALL_TURN : 0;
        ax += away.x * (turn + WALL_CENTRE) * near;
        ay += away.y * (turn + WALL_CENTRE) * near;
      }
      const floor = fish.y - fish.lowest;
      const ceiling = fish.highest - fish.y;
      if (floor < AVOID) {
        const near = Math.min((AVOID - floor) / AVOID, 1.5);
        ay += ((fish.vy < 0 ? -fish.vy * WALL_TURN : 0) + WALL_CENTRE) * near;
      }
      if (ceiling < AVOID) {
        const near = Math.min((AVOID - ceiling) / AVOID, 1.5);
        ay -= ((fish.vy > 0 ? fish.vy * WALL_TURN : 0) + WALL_CENTRE) * near;
      }

      if (fish.startled > 0) {
        const fright = fish.startled / STARTLE_SECONDS;
        ax += fish.startleX * STARTLE_PUSH * fright;
        ay += fish.startleY * STARTLE_PUSH * fright;
      }

      accX[index] = ax;
      accY[index] = ay;
    });

    time += dt;
    swimmers.forEach((fish, index) => {
      if (fish.state === 'travelling') return;
      fish.vx += accX[index]! * dt;
      fish.vy += accY[index]! * dt;
      const speed = Math.hypot(fish.vx, fish.vy);
      const fright = Math.max(fish.startled, 0) / STARTLE_SECONDS;
      const fastest = fish.maxSpeed * (1 + (STARTLE_SPEED - 1) * fright);
      if (speed > fastest) {
        fish.vx *= fastest / speed;
        fish.vy *= fastest / speed;
      }
      fish.startled = Math.max(fish.startled - dt, 0);
      fish.x += fish.vx * dt;
      fish.y += fish.vy * dt;
      contain(fish, letters[fish.letter]!);

      // Which way it looks: turn round (smoothly) once it is clearly going the other way.
      const heading = Math.hypot(fish.vx, fish.vy);
      if (fish.vx * fish.facing < -0.15 * heading) fish.facing = fish.facing === 1 ? -1 : 1;
      const targetYaw = fish.facing === 1 ? 0 : Math.PI;
      const turn = targetYaw - fish.yaw;
      fish.yaw += Math.max(-TURN_RATE * dt, Math.min(TURN_RATE * dt, turn));
      const targetPitch = Math.max(
        -MAX_PITCH,
        Math.min(MAX_PITCH, Math.atan2(fish.vy, Math.max(Math.abs(fish.vx), 0.05))),
      );
      fish.pitch += (targetPitch - fish.pitch) * Math.min(1, PITCH_FOLLOW * dt);

      // Front to back it only drifts a little around where it started.
      fish.z = Math.max(
        -FISH_Z_RANGE,
        Math.min(FISH_Z_RANGE, fish.zHome + Math.sin(time * 0.4 + fish.phase) * 0.05),
      );
    });
    for (const callback of stepCallbacks) callback();
  }

  return {
    swimmers,
    get time() {
      return time;
    },
    step,
    advance(seconds) {
      owed += Math.min(Math.max(seconds, 0), MAX_ADVANCE);
      // The small allowance keeps 60 frames of 1/60 s from losing a step to rounding.
      while (owed >= SWIM_STEP - 1e-9) {
        step();
        owed -= SWIM_STEP;
      }
    },
    onStep(callback) {
      stepCallbacks.add(callback);
      return () => void stepCallbacks.delete(callback);
    },
    add(fish) {
      const index = swimmers.length;
      const swimmer = swimmerFor(fish, index);
      swimmers.push(swimmer);
      inTank[swimmer.letter]!.push(index);
      return index;
    },
    hold(index, held) {
      const fish = swimmers[index]!;
      if (fish.state === 'travelling') return;
      fish.held = held;
      if (!held) return;
      fish.startled = 0;
      fish.target = null;
      fish.state = 'swimming';
    },
    startle(index, x, y) {
      const fish = swimmers[index]!;
      const length = Math.hypot(x, y);
      if (fish.state === 'travelling' || fish.held || length < 1e-6) return;
      fish.startleX = x / length;
      fish.startleY = y / length;
      fish.startled = STARTLE_SECONDS;
      fish.target = null;
      fish.state = 'swimming';
    },
    seek(index, target) {
      const fish = swimmers[index]!;
      if (fish.state === 'travelling' || (target && fish.held)) return;
      fish.target = target;
      fish.state = target ? 'seeking' : 'swimming';
    },
    depart(index, pose) {
      const fish = swimmers[index]!;
      if (fish.state === 'travelling') return;
      const list = inTank[fish.letter]!;
      list.splice(list.indexOf(index), 1);
      fish.state = 'travelling';
      fish.held = false;
      fish.startled = 0;
      fish.target = null;
      fish.travel = pose;
    },
    land(index, arrival) {
      const fish = swimmers[index]!;
      if (fish.state !== 'travelling') return;
      const band = bandFor(letters[arrival.letter]!, fish.size);
      fish.letter = arrival.letter;
      fish.lowest = band.lowest;
      fish.highest = band.highest;
      fish.x = fish.lastX = arrival.x;
      fish.y = fish.lastY = arrival.y;
      fish.vx = arrival.vx;
      fish.vy = arrival.vy;
      fish.wanderX = 0;
      fish.wanderY = 0;
      fish.facing = Math.cos(arrival.yaw) >= 0 ? 1 : -1;
      fish.yaw = arrival.yaw;
      fish.pitch = arrival.pitch;
      fish.z = fish.zHome;
      fish.state = 'swimming';
      fish.travel = null;
      inTank[arrival.letter]!.push(index);
    },
  };
}
