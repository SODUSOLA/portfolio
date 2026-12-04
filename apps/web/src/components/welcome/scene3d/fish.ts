import {
  Color,
  DoubleSide,
  DynamicDrawUsage,
  Group,
  InstancedBufferAttribute,
  InstancedMesh,
  MathUtils,
  Matrix4,
  Quaternion,
  ShaderMaterial,
  Vector2,
  Vector3,
  type BufferGeometry,
} from 'three';
import { clearance, outlineOf } from './containment';
import { createFishGeometry } from './fish-geometry';
import {
  BODY_SHIFT,
  FISH_Z_RANGE,
  halfHeightFor,
  lengthFor,
  roomFor,
  type PlacementLetter,
} from './fish-size';
import { SPAWN_LIMIT, countFor, type FishKind, type FishType } from './fish-settings';
import { createHops, type HopPipe, type Hops } from './hop';
import { createLogoAtlas, styleFor, type AtlasOptions } from './logos';
import { seededRandom } from './ocean';
import { bandFor, createSwim, type Swim } from './swim';
import type { GlassQuality, LetterTank } from './tanks';
import { MAX_WAVE, fillDoneAt } from './water';

/**
 * The swimmers in the tanks (Amendment 4, module 5, and step 9b): the data in `fish-settings.ts`
 * turned into skill logos that swim like fish.
 *
 *  - Every swimmer is one instance of one mesh: a single draw call however many there are. Their
 *    logos come from one shared picture (`logos.ts`).
 *  - A logo always faces the viewer and is never mirrored; when its swimmer turns round, the logo
 *    narrows for a moment and the tail swings over to the other side.
 *  - `placeFish` decides, once and the same way every time, which tank each one lives in and
 *    where. It only picks spots inside the letter's real outline and under the waterline.
 *  - `swim.ts` moves them (flocking, wandering, never leaving the letter); this file draws what it
 *    says: one matrix per swimmer per frame, placed in its tank.
 */

/** The fish appear once their tank has filled, growing from nothing over this long. */
export const REVEAL_DELAY = 0.15;
export const REVEAL_SECONDS = 0.6;
/** A swimmer the visitor is looking at grows by this much (1 is: to twice its size)... */
export const HOLD_GROW = 1;
/** ...comes this far towards the viewer, so it is in front of everyone else... */
export const HOLD_LIFT = 0.9;
/** ...and gets there at about this rate (per second). */
const HOLD_RATE = 12;
/** The fish's outline is traced at this many points per curve. */
const OUTLINE_DIVISIONS = 12;

// ---------- where each fish lives ----------

export interface PlacedFish {
  name: string;
  type: FishType;
  size: number;
  /** Which tank (an index into the letters). */
  letter: number;
  /** Where it hangs, in the tank's own space (the middle of the letter is 0, 0, 0). */
  x: number;
  y: number;
  z: number;
  /** Which way the nose points: 1 right, -1 left. */
  facing: 1 | -1;
  /** Keeps neighbours from drifting and wagging in step. */
  phase: number;
}

export function placementLetters(letters: readonly LetterTank[]): PlacementLetter[] {
  return letters.map((letter) => {
    const { minY, maxY, fill } = letter.water;
    return {
      outline: outlineOf(letter.shapes, OUTLINE_DIVISIONS, letter.centre),
      minY,
      top: minY + fill * (maxY - minY) - MAX_WAVE,
    };
  });
}

/** How finely the tanks are searched for the hero's home, in scene units. */
const HOME_STEP = 0.05;

export interface Home {
  letter: number;
  /** Spots in the biggest stretch of open water, all connected to each other. */
  spots: Array<{ x: number; y: number }>;
}

/**
 * Where a big swimmer should live. Most letters only have small pockets of room for one, so a
 * random tank would often leave it stuck in a corner: this finds the tank with the longest
 * connected stretch of open water (its width plus its height). `null` if it fits nowhere.
 */
export function roomiestWater(letters: readonly PlacementLetter[], size: number): Home | null {
  const room = roomFor(size);
  let best: Home | null = null;
  let bestSpan = -1;
  letters.forEach((tank, letter) => {
    const { outline } = tank;
    const { lowest, highest } = bandFor(tank, size);
    if (highest <= lowest) return;
    const across = Math.floor((outline.maxX - outline.minX) / HOME_STEP) + 1;
    const up = Math.floor((highest - lowest) / HOME_STEP) + 1;
    const open = new Set<number>();
    for (let row = 0; row < up; row += 1) {
      for (let column = 0; column < across; column += 1) {
        const x = outline.minX + column * HOME_STEP;
        if (clearance(outline, x, lowest + row * HOME_STEP) >= room)
          open.add(row * across + column);
      }
    }
    // Gather the open spots into connected patches and keep the longest one.
    for (const first of open) {
      open.delete(first);
      const patch = [first];
      for (let next = 0; next < patch.length; next += 1) {
        const column = patch[next]! % across;
        for (const rows of [-across, 0, across]) {
          for (const columns of [-1, 0, 1]) {
            if (column + columns < 0 || column + columns >= across) continue;
            const neighbour = patch[next]! + rows + columns;
            if (open.delete(neighbour)) patch.push(neighbour);
          }
        }
      }
      const columns = patch.map((cell) => cell % across);
      const rows = patch.map((cell) => Math.floor(cell / across));
      const span =
        Math.max(...columns) - Math.min(...columns) + Math.max(...rows) - Math.min(...rows);
      if (span > bestSpan) {
        bestSpan = span;
        best = {
          letter,
          spots: patch.map((cell) => ({
            x: outline.minX + (cell % across) * HOME_STEP,
            y: lowest + Math.floor(cell / across) * HOME_STEP,
          })),
        };
      }
    }
  });
  return best;
}

/** Seed for the placement, so the same fish are in the same tanks on every visit. */
const PLACEMENT_SEED = 20261202;
/** How many random spots to try in one tank before moving on to the next. */
const TRIES_PER_TANK = 24;

/**
 * Gives every fish a tank and a spot. A fish goes where it has room: inside the letter's outline
 * (with a margin for its size and for the glass wall), under the waterline, and clear of the fish
 * already there. A fish that finds no room in any tank is left out rather than squeezed in.
 * The hero goes to the roomiest water (`roomiestWater`).
 */
export function placeFish(
  plan: readonly FishKind[],
  quality: GlassQuality,
  letters: readonly PlacementLetter[],
): PlacedFish[] {
  const random = seededRandom(PLACEMENT_SEED);
  const queue: FishKind[] = [];
  // One of each kind in turn, so a skill's fish end up spread across the name.
  const rounds = Math.max(0, ...plan.map((kind) => countFor(kind, quality)));
  for (let round = 0; round < rounds; round += 1) {
    for (const kind of plan) if (round < countFor(kind, quality)) queue.push(kind);
  }

  const placed: PlacedFish[] = [];
  const inTank: PlacedFish[][] = letters.map(() => []);
  queue.forEach((kind, order) => {
    const length = lengthFor(kind.size);
    // Room needed all round: half the glass wall, the fish's own half-size and a margin.
    const room = roomFor(kind.size);
    const add = (index: number, x: number, y: number) => {
      const fish: PlacedFish = {
        name: kind.name,
        type: kind.type,
        size: kind.size,
        letter: index,
        x,
        y,
        z: (random() * 2 - 1) * FISH_Z_RANGE,
        facing: random() < 0.5 ? 1 : -1,
        phase: random() * Math.PI * 2,
      };
      inTank[index]!.push(fish);
      placed.push(fish);
    };

    if (kind.type === 'hero') {
      const home = roomiestWater(letters, kind.size);
      if (home) {
        const spot = home.spots[Math.floor(random() * home.spots.length)]!;
        add(home.letter, spot.x, spot.y);
      }
      return;
    }

    // Golden-ratio steps pick a different starting tank for each fish, evenly spread.
    const first = Math.floor((((order + 1) * 0.6180339887) % 1) * letters.length);

    for (let step = 0; step < letters.length; step += 1) {
      const index = (first + step) % letters.length;
      const tank = letters[index]!;
      const { lowest, highest } = bandFor(tank, kind.size);
      if (highest <= lowest) continue;

      for (let attempt = 0; attempt < TRIES_PER_TANK; attempt += 1) {
        const x = tank.outline.minX + random() * (tank.outline.maxX - tank.outline.minX);
        const y = lowest + random() * (highest - lowest);
        if (clearance(tank.outline, x, y) < room) continue;
        const crowded = inTank[index]!.some((other) => {
          const otherLength = lengthFor(other.size);
          const across = ((length + otherLength) / 2) * 0.95;
          const down = (halfHeightFor(1) / lengthFor(1)) * (length + otherLength) * 0.95;
          return ((x - other.x) / across) ** 2 + ((y - other.y) / down) ** 2 < 1;
        });
        if (crowded) continue;

        add(index, x, y);
        return;
      }
    }
  });
  return placed;
}

// ---------- drawing them ----------

/** How much of the swimming simulation's tilt a logo shows in a tank (all of it in a pipe). */
export const LOGO_TILT = 0.5;
/** While turning round, the logo narrows to no less than this. It never flips over. */
export const TURN_SQUASH = 0.45;

const VERTEX = /* glsl */ `
  attribute float aPart;   // 0 the logo, 1 the tail, 2 the tail's edge
  attribute vec2 aCell;    // per swimmer: the corner of its logo in the shared picture
  attribute vec3 aTail;    // per swimmer: the colour of its tail
  attribute float aPhase;  // per swimmer: so no two wag in step
  attribute float aTurn;   // per swimmer: 1 heading right, -1 left, in between while turning
  uniform float uTime;
  uniform vec2 uCellSize;
  varying vec2 vUv;
  varying vec3 vTail;
  varying float vPart;

  void main() {
    vec3 p = position;
    if (aPart > 0.5) {
      // Only the far end of the tail moves much. The tail goes to the side behind.
      float tailAmount = clamp((-position.x - 0.4) * 2.2, 0.0, 1.0);
      p.y += sin(uTime * 8.0 + aPhase) * 0.13 * tailAmount;
      p.x = (p.x + ${BODY_SHIFT.toFixed(3)}) * aTurn;
    } else {
      // The logo only narrows while turning: its width never goes negative, so never mirrored.
      // It sits a little ahead of the swimmer's middle, on whichever side the nose is.
      p.x = p.x * max(abs(aTurn), ${TURN_SQUASH.toFixed(2)}) + ${BODY_SHIFT.toFixed(3)} * aTurn;
    }
    vUv = aCell + uv * uCellSize;
    vTail = aTail;
    vPart = aPart;
    gl_Position = projectionMatrix * modelViewMatrix * instanceMatrix * vec4(p, 1.0);
  }
`;

const FRAGMENT = /* glsl */ `
  uniform sampler2D uAtlas;
  uniform vec3 uEdge;
  varying vec2 vUv;
  varying vec3 vTail;
  varying float vPart;

  void main() {
    vec4 colour = vPart < 0.5 ? texture2D(uAtlas, vUv)
                              : vec4(vPart < 1.5 ? vTail : uEdge, 1.0);
    if (colour.a < 0.05) discard; // the empty corners of a logo's square
    gl_FragColor = colour;
    #include <colorspace_fragment>
  }
`;

export interface FishOptions {
  letters: readonly LetterTank[];
  plan: readonly FishKind[];
  quality: GlassQuality;
  /** How the logo picture is drawn (tests pass their own canvas). */
  atlas?: AtlasOptions;
  /**
   * The pipes under the letters (module 7). With them, a school fish now and then travels through
   * the pipes to a neighbouring letter (module 8). Without them the fish stay where they are.
   */
  pipes?: readonly HopPipe[];
}

/** Where one swimmer is, for pointing at it. */
export interface Sight {
  /** The middle of its logo, in the fish group's space. */
  position: Vector3;
  /** Half the width of its logo as drawn now, in the same space. */
  radius: number;
}

export interface Fish {
  readonly group: Group;
  /** Every swimmer, spawned ones included (they are added at the end). */
  readonly placed: readonly PlacedFish[];
  /** Where each swimmer is now and which way it is going (same order as `placed`). */
  readonly swim: Swim;
  /** Letter hopping, if there are pipes to hop through. */
  readonly hops: Hops | undefined;
  /** The one mesh that draws every swimmer (empty when there are none). */
  readonly meshes: readonly InstancedMesh[];
  /** Which instance of the mesh each swimmer is (same order as `placed`). */
  readonly slots: readonly number[];
  readonly geometry: BufferGeometry;
  readonly material: ShaderMaterial;
  /** Call every frame. */
  update(elapsed: number): void;
  /**
   * Where swimmer `index` is, written into `into`. `null` if it cannot be pointed at: not yet in
   * view, or away in the pipes.
   */
  sight(index: number, into: Vector3): Sight | null;
  /** Hold this swimmer still and show it big, letting any other go. `null` lets all go. */
  select(index: number | null): void;
  readonly selected: number | null;
  /** What a swimmer is called, and the line about it if one has been written. */
  about(index: number): { name: string; description?: string };
  /**
   * Calls out the skill this swimmer spawns, which darts away from it. Returns the new swimmer's
   * index, or `null` if it spawns nothing, is in the pipes, or its limit is reached.
   */
  spawn(index: number): number | null;
}

/** Draw order: after the water (see `WATER_RENDER_ORDER`) and the glass, so the fish show inside. */
export const FISH_RENDER_ORDER = 3;

export function createFish({
  letters,
  plan,
  quality,
  atlas: atlasOptions,
  pipes,
}: FishOptions): Fish {
  const spaces = placementLetters(letters);
  const placed = placeFish(plan, quality, spaces);
  const kinds = new Map<string, FishKind>();
  for (const kind of plan) {
    kinds.set(kind.name, kind);
    if (kind.child) kinds.set(kind.child.name, kind.child);
  }
  const children = plan.flatMap((kind) => (kind.child ? [kind.child] : []));
  // Room in the mesh for every swimmer there could ever be.
  const capacity = placed.length ? placed.length + children.length * SPAWN_LIMIT : 0;
  const swim = createSwim(placed, spaces);
  // Where each letter stands; the pipes are laid out from these.
  const bases = letters.map((letter) => ({ x: letter.mesh.position.x, y: letter.mesh.position.y }));
  const hops =
    pipes && pipes.length === letters.length && letters.length > 1
      ? createHops({ swim, letters: spaces, pipes, bases })
      : undefined;
  const group = new Group();
  group.name = 'fish';

  const geometry = createFishGeometry();
  const atlas = createLogoAtlas([...kinds.keys()], atlasOptions);
  const time = { value: 0 };
  // In the transparent group on purpose, so the swimmers are drawn after the glass. Behind a
  // refracting letter anything small is smeared into a blur (the glass looks at a small copy of
  // the scene); drawn after it, the logos stay sharp. No lighting or fog: brand colours as they are.
  const material = new ShaderMaterial({
    vertexShader: VERTEX,
    fragmentShader: FRAGMENT,
    uniforms: {
      uTime: time,
      uAtlas: { value: atlas.texture },
      uCellSize: { value: new Vector2(...atlas.cellSize) },
      uEdge: { value: new Color('#04181f') },
    },
    transparent: true,
    side: DoubleSide, // the tail is turned inside out when it swings to the other side
  });
  // The picture sits inside a uniform, where the scene's clean-up does not look.
  material.addEventListener('dispose', () => atlas.texture.dispose());

  // Bigger swimmers are drawn last, so the hero passes in front of the schools.
  const order = placed
    .map((_fish, index) => index)
    .sort((a, b) => placed[a]!.size - placed[b]!.size);
  const slots: number[] = [];
  order.forEach((index, slot) => (slots[index] = slot));

  const meshes: InstancedMesh[] = [];
  const cells = new InstancedBufferAttribute(new Float32Array(capacity * 2), 2);
  const tails = new InstancedBufferAttribute(new Float32Array(capacity * 3), 3);
  const phases = new InstancedBufferAttribute(new Float32Array(capacity), 1);
  const turns = new InstancedBufferAttribute(new Float32Array(capacity), 1);
  turns.setUsage(DynamicDrawUsage);
  const colour = new Color();
  /** Writes what never changes about a swimmer into its instance. */
  function dress(fish: PlacedFish, slot: number) {
    cells.array.set(atlas.cellFor(fish.name), slot * 2);
    colour.set(styleFor(fish.name).tail).toArray(tails.array, slot * 3);
    phases.setX(slot, fish.phase);
    turns.setX(slot, fish.facing);
    for (const attribute of [cells, tails, phases, turns]) attribute.needsUpdate = true;
  }
  if (placed.length) {
    placed.forEach((fish, index) => dress(fish, slots[index]!));
    geometry.setAttribute('aCell', cells);
    geometry.setAttribute('aTail', tails);
    geometry.setAttribute('aPhase', phases);
    geometry.setAttribute('aTurn', turns);

    const mesh = new InstancedMesh(geometry, material, capacity);
    mesh.count = placed.length;
    mesh.name = 'swimmers';
    mesh.instanceMatrix.setUsage(DynamicDrawUsage); // rewritten every frame
    mesh.frustumCulled = false; // they move; the mesh's own bounds would be stale
    mesh.renderOrder = FISH_RENDER_ORDER;
    meshes.push(mesh);
    group.add(mesh);
  }

  const local = new Matrix4();
  const world = new Matrix4();
  const position = new Vector3();
  const tilt = new Quaternion();
  const scale = new Vector3();
  const forward = new Vector3(0, 0, 1);
  let started: number | undefined;
  let last: number | undefined;
  let since = 0;
  let selected: number | null = null;
  /** How far each swimmer has grown towards its looked-at size, 0 to 1. */
  const grown: number[] = placed.map(() => 0);
  /** When each swimmer starts to appear: when its tank has filled, or when it was spawned. */
  const born: number[] = placed.map((fish) => fillDoneAt(fish.letter) + REVEAL_DELAY);
  const revealOf = (index: number) =>
    MathUtils.smoothstep((since - born[index]!) / REVEAL_SECONDS, 0, 1);
  /** How big a swimmer is drawn now, as a length in the space it is drawn in. */
  const lengthNow = (index: number) => {
    const fish = swim.swimmers[index]!;
    return fish.length * revealOf(index) * (1 + HOLD_GROW * grown[index]!);
  };
  const matrix = new Matrix4();

  return {
    group,
    placed,
    swim,
    hops,
    meshes,
    slots,
    geometry,
    material,
    get selected() {
      return selected;
    },
    about(index) {
      const { name } = placed[index]!;
      const description = kinds.get(name)?.description;
      return description ? { name, description } : { name };
    },
    select(index) {
      if (index === selected) return;
      if (selected !== null) swim.hold(selected, false);
      selected = index !== null && swim.swimmers[index]?.state !== 'travelling' ? index : null;
      if (selected !== null) swim.hold(selected, true);
    },
    sight(index, into) {
      const fish = swim.swimmers[index];
      const mesh = meshes[0];
      if (!fish || !mesh || fish.travel || revealOf(index) < 0.5) return null;
      mesh.getMatrixAt(slots[index]!, matrix);
      // The logo is drawn a little ahead of the swimmer's middle, towards its nose.
      into.set(BODY_SHIFT * Math.cos(fish.yaw), 0, 0).applyMatrix4(matrix);
      return {
        position: into,
        radius: (lengthNow(index) / 2) * letters[fish.letter]!.mesh.scale.x,
      };
    },
    spawn(index) {
      const parent = swim.swimmers[index];
      const child = parent && kinds.get(placed[index]!.name)?.child;
      const mesh = meshes[0];
      if (!parent || !child || !mesh || parent.state === 'travelling') return null;
      if (placed.filter((fish) => fish.name === child.name).length >= SPAWN_LIMIT) return null;
      // It starts where its parent is: there is room there, as the parent is at least as big.
      const facing = parent.facing === 1 ? -1 : 1;
      const fish: PlacedFish = {
        name: child.name,
        type: child.type,
        size: child.size,
        letter: parent.letter,
        x: parent.x,
        y: parent.y,
        z: parent.zHome,
        facing,
        phase: (placed.length * 2.4) % (Math.PI * 2),
      };
      const added = swim.add(fish);
      placed.push(fish);
      const slot = added; // spawned ones are drawn after everyone who was there first
      slots.push(slot);
      grown.push(0);
      born.push(since);
      dress(fish, slot);
      mesh.count = placed.length;
      // Out behind its parent, up or down by turns.
      swim.startle(added, facing, added % 2 ? 0.8 : -0.8);
      return added;
    },
    update(elapsed) {
      started ??= elapsed;
      since = elapsed - started;
      time.value = elapsed;
      // The fish swim in fixed steps; the first frame has nothing to catch up on.
      const delta = last === undefined ? 0 : elapsed - last;
      swim.advance(delta);
      last = elapsed;
      // One that has gone off into the pipes is no longer being looked at.
      if (selected !== null && !swim.swimmers[selected]!.held) selected = null;
      const mesh = meshes[0];
      if (!mesh) return;
      // Swimmers are placed in their own tank's space.
      for (const letter of letters) letter.mesh.updateMatrix();

      swim.swimmers.forEach((fish, index) => {
        const slot = slots[index]!;
        const wanted = index === selected ? 1 : 0;
        grown[index]! += (wanted - grown[index]!) * Math.min(1, HOLD_RATE * delta);
        // A swimmer in the pipes is placed in the tanks' space, at its full size (the pipe stretches
        // round it); any other is placed in its own tank.
        const travel = fish.travel;
        const length = Math.max(lengthNow(index), 1e-4);
        position.set(travel?.x ?? fish.x, travel?.y ?? fish.y, travel?.z ?? fish.z);
        position.z += HOLD_LIFT * grown[index]!;
        // The turn is drawn by the shader. Here only the tilt: nose up or down on whichever side
        // the nose is.
        const heading = Math.cos(travel?.yaw ?? fish.yaw);
        const pitch = travel ? travel.pitch : fish.pitch * LOGO_TILT;
        tilt.setFromAxisAngle(forward, pitch * heading);
        turns.setX(slot, heading);
        local.compose(position, tilt, scale.setScalar(length));
        if (travel) mesh.setMatrixAt(slot, local);
        else
          mesh.setMatrixAt(slot, world.multiplyMatrices(letters[fish.letter]!.mesh.matrix, local));
      });
      mesh.instanceMatrix.needsUpdate = true;
      turns.needsUpdate = true;
    },
  };
}
