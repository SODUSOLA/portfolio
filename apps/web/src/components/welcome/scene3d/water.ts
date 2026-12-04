import { BackSide, ExtrudeGeometry, Mesh, ShaderMaterial, type Shape } from 'three';
import { readColourToken, srgb } from './ocean';

/**
 * The water inside the glass letters (Amendment 4, module 4): each tank holds its own body of
 * water, a teal-green that reads as separate from the ocean around it.
 *
 *  - The water is a second copy of the letter, pulled in by a constant wall thickness (the
 *    same outline pushed inward), so the glass shell shows all the way round.
 *  - A small shader cuts it off at the "water level" (no extra geometry), and a gentle wave moves
 *    the waterline. The inside faces of the cut-off water are painted as the surface, so looking
 *    into the cut shows a rippling surface without a second mesh to line up.
 *  - The water is opaque, on purpose: the refracting glass only bends what is in its hidden
 *    picture of opaque things, so opaque water is bent and tinted correctly, while see-through
 *    water would be skipped by the glass.
 *  - On the first frames each tank fills from empty to its level.
 */

// ---------- colours ----------

export interface TankColours {
  /** The water near the surface. */
  top: string;
  /** The water at the bottom of the tank. */
  bottom: string;
  /** The surface itself and the bright line where it meets the glass. */
  surface: string;
}

/** Only used when the page's `--tank-*` tokens cannot be read (they mirror globals.css). */
export const DEFAULT_TANK: TankColours = {
  top: '#45d1aa',
  bottom: '#22a58d',
  surface: '#a9f5de',
};

export function readTankColours(element: Element): TankColours {
  const style = getComputedStyle(element);
  return {
    top: readColourToken(style, '--tank-top', DEFAULT_TANK.top),
    bottom: readColourToken(style, '--tank-bottom', DEFAULT_TANK.bottom),
    surface: readColourToken(style, '--tank-surface', DEFAULT_TANK.surface),
  };
}

// ---------- the level, the wave and the fill ----------

/** How thick the glass wall is around the water, in the plane of the letter (scene units). */
export const WALL = 0.16;
/** How thick the glass is in front of and behind the water. */
export const WALL_DEPTH = 0.14;

/** A tank is about this full, and a little more or less per letter so no two match. */
export const FILL_BASE = 0.78;
export const FILL_VARIATION = 0.04;

/** The fill-up: how long one tank takes, and how much later each next letter starts. */
export const FILL_SECONDS = 1.2;
export const FILL_STAGGER = 0.02;

/** The fraction of its height that letter number `index` is filled to (0..1). */
export function fillFor(index: number): number {
  // Golden-ratio steps spread the levels evenly without any visible pattern.
  const spread = ((index + 1) * 0.618033988749895) % 1;
  return FILL_BASE + (spread - 0.5) * 2 * FILL_VARIATION;
}

/** How far through its fill-up a tank is, 0..1, eased: quick at first, settling at the top. */
export function fillProgress(seconds: number, index: number): number {
  const t = Math.min(Math.max((seconds - index * FILL_STAGGER) / FILL_SECONDS, 0), 1);
  return 1 - (1 - t) ** 3;
}

/** The moment (seconds after the fill-up began) that letter number `index` is full. */
export function fillDoneAt(index: number): number {
  return index * FILL_STAGGER + FILL_SECONDS;
}

/**
 * Draw order of the water: the inside faces first, then the outside faces, then (at 3) the fish.
 * The water does not write to the depth buffer, so the fish inside it are not hidden behind its
 * front faces; the fixed order does the job the depth buffer would have done.
 */
export const WATER_RENDER_ORDER = { surface: 1, body: 2 } as const;

/** The two waves that move the waterline, in scene units. Must match `wave()` in the shader. */
export const WAVE = { first: 0.04, second: 0.025 } as const;
export const MAX_WAVE = WAVE.first + WAVE.second;
export function waveOffset(x: number, seconds: number, phase: number): number {
  return (
    Math.sin(x * 1.3 + seconds * 1.1 + phase) * WAVE.first +
    Math.sin(x * 2.1 - seconds * 0.7 + phase * 1.7) * WAVE.second
  );
}

// ---------- the shader ----------

const VERTEX = /* glsl */ `
  varying vec3 vLocal;
  void main() {
    vLocal = position;
    gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
  }
`;

/** Shared by both faces: where the waterline is, and the cut. */
const COMMON = /* glsl */ `
  varying vec3 vLocal;
  uniform float uTime;
  uniform float uLevel;   // where the water would be without waves (the letter's own units)
  uniform float uMinY;    // the bottom of the water
  uniform float uPhase;
  uniform vec3 uTop;
  uniform vec3 uBottom;
  uniform vec3 uSurface;

  vec3 srgbToLinear(vec3 c) {
    return mix(pow((c + 0.055) / 1.055, vec3(2.4)), c / 12.92, step(c, vec3(0.04045)));
  }
  // The same two waves as waveOffset() in water.ts.
  float wave(float x) {
    return sin(x * 1.3 + uTime * 1.1 + uPhase) * ${WAVE.first.toFixed(3)}
         + sin(x * 2.1 - uTime * 0.7 + uPhase * 1.7) * ${WAVE.second.toFixed(3)};
  }
`;

/** The faces you see from outside: the body of the water, darker with depth. */
const BODY_FRAGMENT = /* glsl */ `
  ${COMMON}
  void main() {
    float surfaceY = uLevel + wave(vLocal.x);
    if (vLocal.y > surfaceY) discard;
    // 0 at the surface, 1 at the bottom of the tank.
    float depth = clamp((surfaceY - vLocal.y) / max(surfaceY - uMinY, 0.001), 0.0, 1.0);
    vec3 colour = mix(uTop, uBottom, pow(depth, 0.8));
    // A thin bright line where the water meets the glass.
    float line = smoothstep(0.1, 0.0, surfaceY - vLocal.y);
    colour = mix(colour, uSurface, line * 0.8);
    gl_FragColor = vec4(srgbToLinear(colour), 1.0);
    #include <colorspace_fragment>
  }
`;

/** The inside faces, seen through the cut: the surface, with a slow ripple. */
const SURFACE_FRAGMENT = /* glsl */ `
  ${COMMON}
  void main() {
    float surfaceY = uLevel + wave(vLocal.x);
    if (vLocal.y > surfaceY) discard;
    float ripple = sin(vLocal.x * 4.0 + uTime * 1.6 + uPhase) * sin(vLocal.z * 5.0 - uTime * 1.2);
    vec3 colour = mix(uSurface * 0.85, uSurface, 0.5 + 0.5 * ripple);
    gl_FragColor = vec4(srgbToLinear(colour), 1.0);
    #include <colorspace_fragment>
  }
`;

// ---------- one letter's water ----------

export interface LetterWaterOptions {
  /** The letter's flat outline (with holes). */
  shapes: Shape[];
  /** How far the glass letter is extruded; the water is a little less. */
  depth: number;
  /** How smooth the curves are. */
  curveSegments: number;
  /** Where the glass geometry's middle is, so the water sits exactly inside it. */
  centre: { x: number; y: number };
  /** Which letter this is, for its fill level and its place in the fill-up. */
  index: number;
  colours?: TankColours;
}

export interface LetterWater {
  readonly front: Mesh;
  readonly back: Mesh;
  /** The bottom and top of the water's tank (in the letter's own units). */
  readonly minY: number;
  readonly maxY: number;
  /** The fraction of the tank this letter is filled to when full. */
  readonly fill: number;
  /** Where the water is right now (in the letter's own units), without the waves. */
  readonly level: number;
  /** Call every frame: the scene's clock (for the waves) and the seconds since the fill-up began. */
  update(time: number, sinceStart: number): void;
}

export function createLetterWater({
  shapes,
  depth,
  curveSegments,
  centre,
  index,
  colours = DEFAULT_TANK,
}: LetterWaterOptions): LetterWater {
  // The same outline pushed in by WALL: an extrusion whose bevel moves the contour inward and
  // has no thickness of its own.
  const waterDepth = depth - 2 * WALL_DEPTH;
  const geometry = new ExtrudeGeometry(shapes, {
    depth: waterDepth,
    bevelEnabled: true,
    bevelThickness: 0.001,
    bevelSize: 0,
    bevelOffset: -WALL,
    bevelSegments: 1,
    curveSegments,
  });
  geometry.translate(-centre.x, -centre.y, -waterDepth / 2);
  geometry.computeBoundingBox();
  const { min, max } = geometry.boundingBox!;
  const fill = fillFor(index);
  const target = min.y + fill * (max.y - min.y);

  // Both faces share one set of numbers, so the cut is identical on each.
  const uniforms = {
    uTime: { value: 0 },
    uLevel: { value: min.y - 0.01 },
    uMinY: { value: min.y },
    uPhase: { value: index * 1.7 },
    uTop: { value: srgb(colours.top) },
    uBottom: { value: srgb(colours.bottom) },
    uSurface: { value: srgb(colours.surface) },
  };
  // Opaque (so the glass bends it), but not written to the depth buffer (so the fish inside show).
  const body = new ShaderMaterial({
    vertexShader: VERTEX,
    fragmentShader: BODY_FRAGMENT,
    uniforms,
    depthWrite: false,
  });
  const surface = new ShaderMaterial({
    vertexShader: VERTEX,
    fragmentShader: SURFACE_FRAGMENT,
    uniforms,
    side: BackSide,
    depthWrite: false,
  });
  const front = new Mesh(geometry, body);
  const back = new Mesh(geometry, surface);
  front.name = 'water';
  back.name = 'water-surface';
  front.renderOrder = WATER_RENDER_ORDER.body;
  back.renderOrder = WATER_RENDER_ORDER.surface;

  return {
    front,
    back,
    minY: min.y,
    maxY: max.y,
    fill,
    get level() {
      return uniforms.uLevel.value;
    },
    update(time, sinceStart) {
      uniforms.uTime.value = time;
      // From just under the bottom (nothing visible) up to the tank's level.
      const progress = fillProgress(sinceStart, index);
      uniforms.uLevel.value = min.y - 0.01 + progress * (target - min.y + 0.01);
    },
  };
}
