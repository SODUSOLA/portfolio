import {
  Color,
  CustomBlending,
  DoubleSide,
  Group,
  InstancedBufferAttribute,
  InstancedMesh,
  MathUtils,
  Matrix4,
  Mesh,
  OneFactor,
  OneMinusSrcAlphaFactor,
  Shape,
  ShaderMaterial,
  ShapeGeometry,
  SrcAlphaFactor,
  type BufferGeometry,
  type PerspectiveCamera,
} from 'three';
import {
  DEFAULT_WATER,
  seededRandom,
  visibleSize,
  type ResizeInfo,
  type WaterColours,
} from './ocean';
import type { GlassQuality } from './tanks';

/**
 * The big, far-away life of the ocean (Amendment 4, module 9): a whale, two rays and a distant
 * shoal, standing for the wider community around the name. No names and no labels.
 *
 *  - They are flat silhouettes drawn from outlines in this file: nothing to download.
 *  - They are faint and far back: darker than the water near the surface, and a touch lighter
 *    than it down in the deep, so they can be seen in both without competing with the name.
 *  - They cross the screen very slowly (a minute and a half or more) and come round again. The
 *    whale beats its tail, the rays their wings, and the shoal's fish each drift a little.
 *  - They are drawn straight after the water and before the glass, so they show through the
 *    glass letters and never cover them.
 *
 * Under reduced motion the whole 3D scene stays off (see `Welcome.tsx`), so nothing here moves.
 */

export type CreatureKind = 'whale' | 'ray' | 'shoal';

export interface CreatureSetting {
  kind: CreatureKind;
  /** How far back it swims (the camera is at 30, the name at 0). */
  z: number;
  /** Height on screen: 0 is the middle, 0.5 the top edge, -0.5 the bottom. */
  y: number;
  /** Its length, as a fraction of the screen's width. */
  width: number;
  /** Where its middle is when the page opens: 0 is the middle, -0.5 and 0.5 the edges. */
  startX: number;
  /** Which way it swims: 1 right, -1 left. */
  direction: 1 | -1;
  /** Screen widths per second. */
  speed: number;
  phase: number;
  opacity: number;
  /** Is it there on a tablet too? Tablets get fewer. */
  onTablet: boolean;
}

export const CREATURES: readonly CreatureSetting[] = [
  {
    kind: 'whale',
    z: -40,
    y: 0.33,
    width: 0.32,
    startX: -0.2,
    direction: 1,
    speed: 0.008,
    phase: 0,
    opacity: 0.48,
    onTablet: true,
  },
  {
    kind: 'ray',
    z: -30,
    y: 0.24,
    width: 0.11,
    startX: 0.3,
    direction: -1,
    speed: 0.012,
    phase: 2.1,
    opacity: 0.44,
    onTablet: false,
  },
  {
    kind: 'ray',
    z: -34,
    y: -0.3,
    width: 0.14,
    startX: -0.32,
    direction: 1,
    speed: 0.01,
    phase: 4.4,
    opacity: 0.42,
    onTablet: true,
  },
  {
    kind: 'shoal',
    z: -45,
    y: 0.41,
    width: 0.2,
    startX: 0.24,
    direction: -1,
    speed: 0.006,
    phase: 1.2,
    opacity: 0.55,
    onTablet: true,
  },
];

export const SHOAL_COUNT: Record<GlassQuality, number> = { high: 70, low: 36 };

export const creaturesFor = (quality: GlassQuality) =>
  CREATURES.filter((creature) => quality === 'high' || creature.onTablet);

/**
 * Where a creature's middle is after `elapsed` seconds, in screen widths from the middle. It
 * swims off one side completely before coming back in on the other.
 */
export function positionAt(creature: CreatureSetting, elapsed: number): number {
  const edge = 0.5 + creature.width / 2;
  const travelled = creature.startX + creature.direction * creature.speed * elapsed + edge;
  return MathUtils.euclideanModulo(travelled, 2 * edge) - edge;
}

// ---------- shapes ----------
// All face right (+x) and are about 1 long. Everything is a curve, so each outline has points all
// along it for the movement to bend.

/** A humpback from the side: big blunt head and jaw, a low back fin, a long flipper, wide flukes. */
export function whaleShape(): Shape {
  const shape = new Shape();
  shape.moveTo(0.5, -0.02);
  shape.bezierCurveTo(0.505, 0.035, 0.45, 0.078, 0.34, 0.096);
  shape.bezierCurveTo(0.2, 0.125, 0.02, 0.125, -0.14, 0.086);
  shape.quadraticCurveTo(-0.178, 0.098, -0.2, 0.084); // the low back fin
  shape.quadraticCurveTo(-0.202, 0.068, -0.235, 0.06);
  shape.bezierCurveTo(-0.3, 0.038, -0.36, 0.028, -0.41, 0.032);
  shape.bezierCurveTo(-0.43, 0.08, -0.465, 0.118, -0.525, 0.128); // upper fluke
  shape.bezierCurveTo(-0.5, 0.095, -0.488, 0.068, -0.47, 0.036);
  shape.bezierCurveTo(-0.492, 0.022, -0.525, 0.0, -0.535, -0.05); // lower fluke
  shape.bezierCurveTo(-0.49, -0.038, -0.445, -0.018, -0.4, 0.0);
  shape.bezierCurveTo(-0.3, -0.016, -0.18, -0.075, 0.0, -0.106);
  shape.bezierCurveTo(-0.025, -0.15, -0.085, -0.205, -0.155, -0.23); // the long flipper
  shape.bezierCurveTo(-0.04, -0.23, 0.085, -0.185, 0.15, -0.118);
  shape.bezierCurveTo(0.28, -0.138, 0.44, -0.112, 0.5, -0.02); // the deep jaw
  return shape;
}

/** A manta seen from below: two horns, wide wings and a thin tail. */
export function rayShape(): Shape {
  const shape = new Shape();
  shape.moveTo(0.29, 0);
  shape.quadraticCurveTo(0.3, 0.035, 0.34, 0.045);
  shape.quadraticCurveTo(0.39, 0.062, 0.4, 0.085); // a horn
  shape.quadraticCurveTo(0.33, 0.092, 0.27, 0.088);
  shape.bezierCurveTo(0.16, 0.18, 0.1, 0.36, -0.07, 0.48); // front edge of a wing
  shape.bezierCurveTo(-0.06, 0.32, -0.1, 0.13, -0.22, 0.05); // back edge
  shape.quadraticCurveTo(-0.26, 0.02, -0.3, 0.012);
  shape.quadraticCurveTo(-0.46, 0.004, -0.6, 0); // the tail
  shape.quadraticCurveTo(-0.46, -0.004, -0.3, -0.012);
  shape.quadraticCurveTo(-0.26, -0.02, -0.22, -0.05);
  shape.bezierCurveTo(-0.1, -0.13, -0.06, -0.32, -0.07, -0.48);
  shape.bezierCurveTo(0.1, -0.36, 0.16, -0.18, 0.27, -0.088);
  shape.quadraticCurveTo(0.33, -0.092, 0.4, -0.085);
  shape.quadraticCurveTo(0.39, -0.062, 0.34, -0.045);
  shape.quadraticCurveTo(0.3, -0.035, 0.29, 0);
  return shape;
}

/** One small fish of the shoal. */
export function minnowShape(): Shape {
  const shape = new Shape();
  shape.moveTo(0.5, 0);
  shape.bezierCurveTo(0.3, 0.2, 0.0, 0.18, -0.24, 0.03);
  shape.quadraticCurveTo(-0.38, 0.1, -0.5, 0.2);
  shape.quadraticCurveTo(-0.4, 0, -0.5, -0.2);
  shape.quadraticCurveTo(-0.38, -0.1, -0.24, -0.03);
  shape.bezierCurveTo(0.0, -0.18, 0.3, -0.2, 0.5, 0);
  return shape;
}

// ---------- movement ----------

/** What each kind does to a point `p` of its outline at time `t` (GLSL). */
const MOTION: Record<CreatureKind, string> = {
  // The back half of the body swings up and down, most at the tail.
  whale: /* glsl */ `
    float back = clamp((0.15 - p.x) / 0.65, 0.0, 1.0);
    p.y += sin(t * 0.9 + p.x * 4.0) * 0.045 * back * back;
    p.x += sin(t * 0.45) * 0.015 * clamp((-p.y - 0.1) * 10.0, 0.0, 1.0); // the flipper
  `,
  // The wings fold towards the viewer (so they look narrower) and their tips trail back.
  ray: /* glsl */ `
    float out_ = clamp(abs(p.y) / 0.48, 0.0, 1.0);
    float fold = 0.5 + 0.5 * sin(t * 1.2 - out_ * 1.3);
    p.y *= 0.8 * (1.0 - 0.45 * fold * out_);
    p.x -= 0.08 * fold * out_ * out_;
    float tail = clamp((-0.3 - p.x) / 0.3, 0.0, 1.0);
    p.y += sin(t * 1.1 + p.x * 9.0) * 0.025 * tail;
  `,
  // Each little fish wags its tail.
  shoal: /* glsl */ `
    p.y += sin(t * 3.0 + p.x * 4.0) * 0.07 * clamp(0.2 - p.x, 0.0, 1.0);
  `,
};

const vertexShader = (kind: CreatureKind) => /* glsl */ `
  uniform float uTime;
  uniform float uPhase;
  ${kind === 'shoal' ? 'attribute float aPhase;' : ''}
  varying float vScreenY;

  void main() {
    vec3 p = position;
    float t = uTime + uPhase${kind === 'shoal' ? ' + aPhase' : ''};
    ${MOTION[kind]}
    ${
      kind === 'shoal'
        ? `vec4 place = instanceMatrix * vec4(p, 1.0);
    // And drifts a little about its own spot, so the shoal never moves as one block.
    place.x += sin(t * 0.37) * 0.025;
    place.y += cos(t * 0.51) * 0.018;`
        : 'vec4 place = vec4(p, 1.0);'
    }
    gl_Position = projectionMatrix * modelViewMatrix * place;
    vScreenY = gl_Position.y / gl_Position.w; // -1 at the bottom of the screen, 1 at the top
  }
`;

const FRAGMENT = /* glsl */ `
  uniform vec3 uShadow;
  uniform vec3 uGlimmer;
  uniform float uOpacity;
  uniform float uReveal;
  varying float vScreenY;

  void main() {
    // A shadow against the bright water above; a faint glimmer against the dark water below.
    float high = smoothstep(-0.35, 0.15, vScreenY);
    gl_FragColor = vec4(mix(uGlimmer, uShadow, high), uOpacity * uReveal);
    #include <colorspace_fragment>
  }
`;

// ---------- the creatures ----------

/** They fade in over this many seconds when the page opens. */
export const CREATURE_FADE_SECONDS = 3;
/** Straight after the ocean's backdrop (-10), before anything else. */
export const CREATURE_RENDER_ORDER = -5;
const SHAPE_DETAIL = 10;
const SEED = 20261209;
/** The shoal is this tall compared with how long it is. */
const SHOAL_HEIGHT = 0.36;

export interface CreaturesOptions {
  camera: PerspectiveCamera;
  quality: GlassQuality;
  colours?: WaterColours;
}

export interface Creatures {
  /** Add this to the scene. Everything in it is freed with the scene (`disposeTree`). */
  readonly group: Group;
  /** Call every frame. */
  update(elapsed: number): void;
  /** Call whenever the canvas size changes (and once at the start). */
  resize(info: ResizeInfo): void;
}

/** The little fish of the shoal, scattered through a long, flat cloud that is 1 long. */
function createShoal(geometry: BufferGeometry, material: ShaderMaterial, count: number) {
  const random = seededRandom(SEED);
  const mesh = new InstancedMesh(geometry, material, count);
  const phases = new Float32Array(count);
  const matrix = new Matrix4();
  for (let i = 0; i < count; i += 1) {
    // Evenly spread over an ellipse, thicker in the middle.
    const radius = Math.sqrt(random()) * 0.5;
    const angle = random() * Math.PI * 2;
    const size = 0.045 + random() * 0.025;
    matrix.makeScale(size, size, 1);
    matrix.setPosition(Math.cos(angle) * radius, Math.sin(angle) * radius * SHOAL_HEIGHT, 0);
    mesh.setMatrixAt(i, matrix);
    phases[i] = random() * 40;
  }
  geometry.setAttribute('aPhase', new InstancedBufferAttribute(phases, 1));
  return mesh;
}

export function createCreatures({
  camera,
  quality,
  colours = DEFAULT_WATER,
}: CreaturesOptions): Creatures {
  const group = new Group();
  group.name = 'creatures';

  const time = { value: 0 };
  const reveal = { value: 0 };
  const shadow = new Color(colours.bottom);
  const glimmer = new Color(colours.top).lerp(new Color(colours.glow), 0.2);

  const swimmers = creaturesFor(quality).map((setting) => {
    const material = new ShaderMaterial({
      vertexShader: vertexShader(setting.kind),
      fragmentShader: FRAGMENT,
      uniforms: {
        uTime: time,
        uReveal: reveal,
        uPhase: { value: setting.phase },
        uOpacity: { value: setting.opacity },
        uShadow: { value: shadow },
        uGlimmer: { value: glimmer },
      },
      // Blended like something see-through, but kept in the solid pass: that draws it before the
      // glass, and into the picture the glass bends.
      transparent: false,
      blending: CustomBlending,
      blendSrc: SrcAlphaFactor,
      blendDst: OneMinusSrcAlphaFactor,
      blendSrcAlpha: OneFactor,
      blendDstAlpha: OneMinusSrcAlphaFactor,
      depthWrite: false,
      side: DoubleSide, // swimming left, the outline is turned over
    });
    const shape = { whale: whaleShape, ray: rayShape, shoal: minnowShape }[setting.kind]();
    const geometry = new ShapeGeometry(shape, SHAPE_DETAIL);
    const mesh =
      setting.kind === 'shoal'
        ? createShoal(geometry, material, SHOAL_COUNT[quality])
        : new Mesh(geometry, material);
    mesh.name = setting.kind;
    mesh.renderOrder = CREATURE_RENDER_ORDER;
    mesh.frustumCulled = false; // the movement happens in the shader
    group.add(mesh);
    return { setting, mesh };
  });

  let screens = swimmers.map(() => ({ width: 1, height: 1 }));
  let now = 0;

  function place() {
    swimmers.forEach(({ setting, mesh }, index) => {
      const screen = screens[index]!;
      const bob = Math.sin(now * 0.11 + setting.phase) * 0.008;
      mesh.position.set(
        positionAt(setting, now) * screen.width,
        (setting.y + bob) * screen.height,
        setting.z,
      );
      const length = setting.width * screen.width;
      mesh.scale.set(length * setting.direction, length, 1);
    });
  }

  return {
    group,

    update(elapsed) {
      now = elapsed;
      time.value = elapsed;
      reveal.value = MathUtils.smoothstep(elapsed / CREATURE_FADE_SECONDS, 0, 1);
      place();
    },

    resize({ aspect }) {
      screens = swimmers.map(({ setting }) => visibleSize(camera, aspect, setting.z));
      place();
    },
  };
}
