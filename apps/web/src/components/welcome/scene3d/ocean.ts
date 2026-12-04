import {
  AdditiveBlending,
  BufferGeometry,
  Color,
  Float32BufferAttribute,
  FogExp2,
  Group,
  MathUtils,
  Mesh,
  PlaneGeometry,
  Points,
  ShaderMaterial,
  Vector3,
  Vector4,
  type PerspectiveCamera,
} from 'three';

/**
 * The ocean (Amendment 4, module 2): everything that is "just water" in the 3D welcome.
 *
 *  - a gradient backdrop (lighter at the surface, near-black in the deep) that drifts very slowly;
 *  - depth fog in the water's colour, so later modules' letters and fish fade into the deep;
 *  - a few soft beams of light from the surface, swaying;
 *  - plankton: tiny specks drifting upward, animated entirely on the GPU (one draw call).
 *
 * Deliberately subtle: the name is the star, so the effects never get bright enough to hurt the
 * contrast of the name, role and tagline that sit on top of the canvas.
 *
 * Colours are written as sRGB values straight into the shaders (the custom shaders do not go
 * through three's output conversion), so they match the CSS tokens exactly.
 */

// ---------- colours ----------

export interface WaterColours {
  /** The surface. */
  top: string;
  /** The deep. */
  bottom: string;
  /** Light shafts and plankton. */
  glow: string;
}

/** Only used when the page's `--water-*` tokens cannot be read (they mirror globals.css). */
export const DEFAULT_WATER: WaterColours = {
  top: '#0f4c5c',
  bottom: '#04141c',
  glow: '#5ec8d8',
};

const HEX = /^#[0-9a-f]{6}$/i;

/** One `#rrggbb` colour from a CSS variable, or `fallback` if it is missing or not that format. */
export function readColourToken(style: CSSStyleDeclaration, name: string, fallback: string) {
  const value = style.getPropertyValue(name).trim();
  return HEX.test(value) ? value : fallback;
}

/** The water colours from the page's `--water-*` CSS variables: one source of truth. */
export function readWaterColours(element: Element): WaterColours {
  const style = getComputedStyle(element);
  return {
    top: readColourToken(style, '--water-top', DEFAULT_WATER.top),
    bottom: readColourToken(style, '--water-bottom', DEFAULT_WATER.bottom),
    glow: readColourToken(style, '--water-glow', DEFAULT_WATER.glow),
  };
}

/** `#rrggbb` as sRGB floats (0..1), for a shader uniform. */
export const srgb = (hex: string) =>
  new Vector3(
    parseInt(hex.slice(1, 3), 16) / 255,
    parseInt(hex.slice(3, 5), 16) / 255,
    parseInt(hex.slice(5, 7), 16) / 255,
  );

// ---------- sizes ----------

/** How much of the scene a camera sees on the plane at depth `z` (world units). */
export function visibleSize(camera: PerspectiveCamera, aspect: number, z: number) {
  const height = 2 * Math.tan(MathUtils.degToRad(camera.fov / 2)) * (camera.position.z - z);
  return { width: height * aspect, height };
}

/** Fewer specks on tablets: less to draw, and the screen is smaller anyway. */
export const planktonCountFor = (width: number) => (width >= 1024 ? 300 : 150);

/** A small deterministic random generator, so the ocean looks the same on every visit. */
export function seededRandom(seed: number) {
  let state = seed >>> 0;
  return () => {
    state = (state + 0x6d2b79f5) >>> 0;
    let t = state;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

// ---------- the pieces ----------

/** Where the beams start, as a fraction of the screen width, and how they slant and sway. */
export const BEAMS = [
  { x: -0.42, width: 0.1, angle: 0.22, speed: 0.31, phase: 0.0, strength: 0.8 },
  { x: -0.17, width: 0.07, angle: 0.12, speed: 0.43, phase: 1.7, strength: 0.6 },
  { x: 0.06, width: 0.13, angle: -0.05, speed: 0.27, phase: 3.1, strength: 1.0 },
  { x: 0.3, width: 0.08, angle: -0.16, speed: 0.37, phase: 4.6, strength: 0.65 },
  { x: 0.5, width: 0.11, angle: -0.28, speed: 0.33, phase: 5.8, strength: 0.75 },
] as const;

/** Beams sit well behind everything else, so they read as light from above, not as objects. */
const BEAM_Z = -20;
/** The brightest a beam ever gets (it is added to the water). Kept low for text contrast. */
const BEAM_OPACITY = 0.14;
/** Plankton live between these depths; the camera is at z = 30. */
const PLANKTON_DEPTH = 36;
const PLANKTON_CENTRE_Z = -8;
const PLANKTON_OPACITY = 0.7;

const BACKDROP_VERTEX = /* glsl */ `
  varying vec2 vUv;
  void main() {
    vUv = uv;
    // Straight to clip space: the backdrop always fills the screen, whatever the camera does.
    gl_Position = vec4(position.xy, 0.999, 1.0);
  }
`;

const BACKDROP_FRAGMENT = /* glsl */ `
  varying vec2 vUv;
  uniform vec3 uTop;
  uniform vec3 uBottom;
  uniform vec3 uGlow;
  uniform float uTime;

  vec3 srgbToLinear(vec3 c) {
    return mix(pow((c + 0.055) / 1.055, vec3(2.4)), c / 12.92, step(c, vec3(0.04045)));
  }

  // Cheap noise, to break up banding in the dark gradient.
  float hash(vec2 p) {
    return fract(sin(dot(p, vec2(12.9898, 78.233))) * 43758.5453);
  }

  void main() {
    // vUv.y is 1 at the top. The surface-to-deep line wobbles very slightly, and slowly.
    float t = 1.0 - clamp(vUv.y + 0.015 * sin(vUv.x * 3.0 + uTime * 0.15), 0.0, 1.0);
    vec3 colour = mix(uTop, uBottom, t);
    // A faint, breathing glow just under the surface.
    float glow = exp(-pow((1.0 - vUv.y) * 2.5, 2.0)) * 0.1 * (0.8 + 0.2 * sin(uTime * 0.2));
    colour += uGlow * glow;
    colour += (hash(gl_FragCoord.xy) - 0.5) / 255.0;
    // The colours above are sRGB, mixed the way the page's CSS gradient mixes them. Hand them over
    // as linear light and let three encode them for whatever is being drawn to: the screen, or
    // the hidden picture the refracting glass looks through (which is linear). Writing raw sRGB
    // numbers there made the glass see a washed-out, too-bright ocean.
    gl_FragColor = vec4(srgbToLinear(colour), 1.0);
    #include <colorspace_fragment>
  }
`;

const BEAM_VERTEX = /* glsl */ `
  varying vec2 vUv;
  void main() {
    vUv = uv;
    gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
  }
`;

const BEAM_FRAGMENT = /* glsl */ `
  varying vec2 vUv;
  uniform vec3 uColour;
  uniform float uStrength;
  uniform float uPhase;
  uniform float uTime;
  void main() {
    // Soft edges across the beam, and a fade along it: gone well before the middle of the screen.
    float across = pow(1.0 - abs(vUv.x * 2.0 - 1.0), 2.0);
    float depth = 1.0 - vUv.y; // 0 at the surface, 1 at the beam's end
    float along = pow(1.0 - smoothstep(0.0, 1.0, depth), 1.6);
    // Brightness drifts down the beam, so it shimmers instead of glowing evenly.
    float shimmer = 0.75 + 0.25 * sin(uTime * 0.6 + uPhase + depth * 4.0);
    gl_FragColor = vec4(uColour, across * along * uStrength * shimmer);
  }
`;

const PLANKTON_VERTEX = /* glsl */ `
  attribute vec4 aSeed; // x: rise speed, y: phase, z: size in px, w: twinkle rate
  uniform float uTime;
  uniform float uPixelRatio;
  uniform vec4 uVolume; // x, y: screen-sized area at z = 0; z: depth range; w: centre depth
  varying float vAlpha;

  void main() {
    // 'position' is a point in the unit cube; 'rise' wraps from the bottom back to the top.
    float rise = fract(position.y + 0.5 + uTime * aSeed.x * 0.03);
    float z = position.z * uVolume.z + uVolume.w;
    // Spread widens with distance from the camera (z = 30) so far specks still fill the screen.
    float spread = (30.0 - z) / 30.0;
    vec3 p = vec3(position.x * uVolume.x * spread, (rise - 0.5) * uVolume.y * spread, z);
    p.x += sin(uTime * 0.4 * aSeed.x + aSeed.y * 6.2831) * 0.8;
    p.z += cos(uTime * 0.3 + aSeed.y * 6.2831) * 0.6;

    vec4 view = modelViewMatrix * vec4(p, 1.0);
    gl_Position = projectionMatrix * view;
    float dist = -view.z;
    gl_PointSize = aSeed.z * uPixelRatio * (30.0 / dist);

    float edge = smoothstep(0.0, 0.1, rise) * smoothstep(1.0, 0.9, rise); // no popping at the wrap
    float twinkle = 0.65 + 0.35 * sin(uTime * aSeed.w + aSeed.y * 20.0);
    vAlpha = edge * twinkle * clamp(1.4 - dist / 80.0, 0.0, 1.0);
  }
`;

const PLANKTON_FRAGMENT = /* glsl */ `
  uniform vec3 uColour;
  uniform float uOpacity;
  varying float vAlpha;
  void main() {
    float d = length(gl_PointCoord - 0.5);
    float soft = smoothstep(0.5, 0.0, d);
    gl_FragColor = vec4(uColour, soft * soft * vAlpha * uOpacity);
  }
`;

// ---------- the ocean ----------

export interface OceanOptions {
  camera: PerspectiveCamera;
  colours?: WaterColours;
  /** How many specks of plankton. See `planktonCountFor`. */
  planktonCount?: number;
}

export interface ResizeInfo {
  width: number;
  height: number;
  aspect: number;
  pixelRatio: number;
}

export interface Ocean {
  /** Add this to the scene. Everything in it is freed with the scene (`disposeTree`). */
  readonly group: Group;
  /** Assign to `scene.fog`. */
  readonly fog: FogExp2;
  /** Call every frame. */
  update(elapsed: number): void;
  /** Call whenever the canvas size changes (and once at the start). */
  resize(info: ResizeInfo): void;
}

export function createOcean({
  camera,
  colours = DEFAULT_WATER,
  planktonCount = planktonCountFor(1024),
}: OceanOptions): Ocean {
  const group = new Group();
  group.name = 'ocean';

  // One time value shared by every shader.
  const time = { value: 0 };
  const glow = srgb(colours.glow);

  // Fog: the colour a far-away thing fades into, about three-fifths of the way down the water.
  const fog = new FogExp2(
    new Color(colours.top).lerp(new Color(colours.bottom), 0.6).getHex(),
    0.012,
  );

  // The backdrop.
  const backdrop = new Mesh(
    new PlaneGeometry(2, 2),
    new ShaderMaterial({
      vertexShader: BACKDROP_VERTEX,
      fragmentShader: BACKDROP_FRAGMENT,
      uniforms: {
        uTop: { value: srgb(colours.top) },
        uBottom: { value: srgb(colours.bottom) },
        uGlow: { value: glow },
        uTime: time,
      },
      depthTest: false,
      depthWrite: false,
    }),
  );
  backdrop.name = 'backdrop';
  backdrop.renderOrder = -10; // before everything else
  backdrop.frustumCulled = false;
  group.add(backdrop);

  // The light beams. Each hangs from a pivot at the surface, so swaying swings the far end.
  const beams = BEAMS.map((beam) => {
    const pivot = new Group();
    const mesh = new Mesh(
      new PlaneGeometry(1, 1),
      new ShaderMaterial({
        vertexShader: BEAM_VERTEX,
        fragmentShader: BEAM_FRAGMENT,
        uniforms: {
          uColour: { value: glow },
          uStrength: { value: beam.strength * BEAM_OPACITY },
          uPhase: { value: beam.phase },
          uTime: time,
        },
        transparent: true,
        blending: AdditiveBlending,
        depthWrite: false,
      }),
    );
    pivot.add(mesh);
    pivot.position.z = BEAM_Z;
    group.add(pivot);
    return { ...beam, pivot, mesh };
  });

  // The plankton: positions are points in a unit cube; the shader scales them to the screen.
  const random = seededRandom(20260701);
  const positions = new Float32Array(planktonCount * 3);
  const seeds = new Float32Array(planktonCount * 4);
  for (let i = 0; i < planktonCount; i += 1) {
    positions.set([random() - 0.5, random() - 0.5, random() - 0.5], i * 3);
    seeds.set(
      [
        0.4 + random() * 0.6, // rise speed
        random(), // phase
        2.5 + random() * 3.5, // size
        0.6 + random() * 1.4, // twinkle rate
      ],
      i * 4,
    );
  }
  const planktonGeometry = new BufferGeometry();
  planktonGeometry.setAttribute('position', new Float32BufferAttribute(positions, 3));
  planktonGeometry.setAttribute('aSeed', new Float32BufferAttribute(seeds, 4));
  const volume = new Vector4(1, 1, PLANKTON_DEPTH, PLANKTON_CENTRE_Z);
  const pixelRatio = { value: 1 };
  const plankton = new Points(
    planktonGeometry,
    new ShaderMaterial({
      vertexShader: PLANKTON_VERTEX,
      fragmentShader: PLANKTON_FRAGMENT,
      uniforms: {
        uColour: { value: glow },
        uOpacity: { value: PLANKTON_OPACITY },
        uTime: time,
        uPixelRatio: pixelRatio,
        uVolume: { value: volume },
      },
      transparent: true,
      blending: AdditiveBlending,
      depthWrite: false,
    }),
  );
  plankton.name = 'plankton';
  plankton.frustumCulled = false; // its real extent is set in the shader, not by its points
  group.add(plankton);

  return {
    group,
    fog,

    update(elapsed) {
      time.value = elapsed;
      for (const beam of beams) {
        beam.pivot.rotation.z = beam.angle + Math.sin(elapsed * beam.speed + beam.phase) * 0.04;
      }
    },

    resize({ aspect, pixelRatio: ratio }) {
      pixelRatio.value = ratio;

      const beamPlane = visibleSize(camera, aspect, BEAM_Z);
      const top = beamPlane.height * 0.55; // a little above the top edge
      const length = beamPlane.height * 0.7;
      for (const beam of beams) {
        beam.pivot.position.set(beam.x * beamPlane.width, top, BEAM_Z);
        beam.mesh.scale.set(beam.width * beamPlane.width, length, 1);
        beam.mesh.position.y = -length / 2; // hang down from the pivot
      }

      const screen = visibleSize(camera, aspect, 0);
      volume.x = screen.width * 1.1;
      volume.y = screen.height * 1.1;
    },
  };
}
