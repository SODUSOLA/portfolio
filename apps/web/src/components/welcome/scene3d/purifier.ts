import {
  AdditiveBlending,
  BoxGeometry,
  BufferAttribute,
  BufferGeometry,
  CylinderGeometry,
  DoubleSide,
  DynamicDrawUsage,
  Group,
  MathUtils,
  Mesh,
  MeshStandardMaterial,
  NormalBlending,
  Points,
  ShaderMaterial,
  SphereGeometry,
  TubeGeometry,
  Vector3,
  type Blending,
  type CatmullRomCurve3,
  type Material,
  type PerspectiveCamera,
} from 'three';
import { GLOW_LAYER } from './bloom';
import { outlineOf } from './containment';
import { seededRandom, srgb, type ResizeInfo } from './ocean';
import { TUBE_RADIUS, TUBE_TUCK, curveThrough, footPort, planPipes, type Point2 } from './pipes';
import { createSwellingTube, radiusAt, type Bulge } from './swell';
import type { GlassQuality, LetterTank } from './tanks';
import { DEFAULT_TANK, FILL_STAGGER } from './water';

/**
 * The purifier and its pipes (Amendment 4, module 7): a machine under the word that cleans
 * ocean water and pumps it up a glass tube into every letter.
 *
 *  - The machine is a few simple solids: a manifold along the top (where the tubes start), a body
 *    with three glowing filter columns, two dials and an indicator lamp.
 *  - The intake is a short pipe with a funnel mouth in the ocean; murky specks drift into it.
 *  - Each letter has a glass tube (`pipes.ts` plans the route) that ends in a metal collar fixed
 *    to the letter's foot.
 *  - Specks of clean water flow along each tube, murky at the intake and clear by the outlet. A
 *    tube's flow starts when its tank starts to fill, so the pipes seem to be filling the tanks.
 *
 * The tube curves are returned, because module 8 sends fish along them from letter to letter.
 */

// ---------- sizes ----------

const BODY_HEIGHT = 2.3;
const BODY_DEPTH = 1.6;
const MANIFOLD_HEIGHT = 0.5;
const MANIFOLD_DEPTH = 1.0;
/** How much wider the body is than the row of tube ports. */
const BODY_MARGIN = 2.8;
const COLLAR_RADIUS = 0.26;
const COLLAR_HEIGHT = 0.5;
const STUB_RADIUS = 0.17;
const STUB_HEIGHT = 0.14;
/** How far a metal fitting stands proud of the glass when both are stretched round a fish. */
const FITTING_ROOM = 0.04;
const INTAKE_RADIUS = 0.14;

/** Machine and tubes fade in over this many seconds, alongside the glass letters. */
const FADE_SECONDS = 0.9;
/** The lamp and the glowing columns come on over this many seconds. */
const POWER_SECONDS = 1.2;

// ---------- the look ----------

export interface PurifierColours {
  /** The glow of the columns, the lamp and the clean water. */
  glow: string;
}
const DEFAULT_COLOURS: PurifierColours = { glow: DEFAULT_TANK.top };

const METAL = '#2c4652';
const TRIM = '#7a99a3';
const DARK_FACE = '#0d242b';
const CLEAR_WATER = '#d8fff4';
/** Clean water is a little cloudy where it leaves the manifold and clears over the first stretch. */
const CLOUDY_WATER = '#8fb8ae';
const MURKY_WATER = '#8d7e55';

const TUBE_OPACITY = 0.34;

// ---------- flow ----------

/** Specks in each tube and in the intake. Tablets get half. */
export const FLOW_COUNT = {
  high: { perTube: 12, intake: 28 },
  low: { perTube: 6, intake: 14 },
} as const;
// Enough pieces along a tube for the bulge round a fish to look round.
const TUBE_SEGMENTS = { high: 96, low: 64 } as const;
const TUBE_SIDES = { high: 10, low: 6 } as const;

/** How fast the specks travel, in scene units per second. */
const TUBE_SPEED = 2.4;
const INTAKE_SPEED = 1.7;
/** A tube's flow ramps up over this long once its tank starts to fill. */
const FLOW_RAMP_SECONDS = 0.6;
/** Where along a tube the water finishes clearing (0 = manifold, 1 = letter). */
const CLEARS_BY = 0.35;
const SPECK_SIZE = 0.24;
const MURKY_SIZE = 0.34;
const SAMPLES = 96;

// ---------- the result ----------

/** One tube, from the manifold to the foot of a letter. */
export interface Pipe {
  /** Which tank it feeds (an index into the letters). */
  readonly letter: number;
  /** Where it meets the letter, in the letter's own space (the middle of the letter is 0, 0). */
  readonly port: Point2;
  /** The path in the tanks' group space, from the manifold to the letter. */
  readonly curve: CatmullRomCurve3;
  readonly length: number;
}

export interface PurifierOptions {
  letters: readonly LetterTank[];
  quality: GlassQuality;
  camera: PerspectiveCamera;
  colours?: PurifierColours;
}

export interface Purifier {
  readonly group: Group;
  /** One tube per letter, in the same order as the letters. */
  readonly pipes: readonly Pipe[];
  /** The path the murky water takes: from the open ocean, along the intake pipe, into the machine. */
  readonly intake: CatmullRomCurve3;
  /** How many specks of water flow in all. */
  readonly specks: number;
  /** Call every frame, after the tanks have moved. */
  update(elapsed: number): void;
  /** Stretch the pipes and their fittings round the fish in them. Call after the fish have moved. */
  swell(bulges: readonly Bulge[]): void;
  /** Call whenever the canvas changes size. */
  resize(info: ResizeInfo): void;
}

// ---------- the specks ----------

interface Stream {
  /** Points along the path, evenly spaced: x, y, z, x, y, z ... */
  samples: Float32Array;
  length: number;
  /** Seconds after the start that this stream begins to flow. */
  start: number;
  speed: number;
  count: number;
  /** Colour at the start and end of the path (the first stretch blends between them). */
  from: Vector3;
  to: Vector3;
  size: number;
}

function sampleCurve(curve: CatmullRomCurve3): { samples: Float32Array; length: number } {
  const points = curve.getSpacedPoints(SAMPLES);
  const samples = new Float32Array(points.length * 3);
  points.forEach((p, i) => p.toArray(samples, i * 3));
  return { samples, length: curve.getLength() };
}

const SPECK_VERTEX = /* glsl */ `
  attribute vec3 aColour;
  attribute float aAlpha;
  attribute float aSize;
  uniform float uPxScale; // pixels per scene unit at distance 1 from the camera
  uniform float uTargetScale; // below 1 when drawing into a smaller picture (for bloom)
  varying vec3 vColour;
  varying float vAlpha;
  void main() {
    vec4 view = modelViewMatrix * vec4(position, 1.0);
    gl_Position = projectionMatrix * view;
    // The name is scaled to fit the screen, and the specks scale with it.
    float scale = length(modelMatrix[0].xyz);
    gl_PointSize = max(aSize * scale * uPxScale / -view.z, 1.5) * uTargetScale;
    vColour = aColour;
    vAlpha = aAlpha;
  }
`;

const SPECK_FRAGMENT = /* glsl */ `
  varying vec3 vColour;
  varying float vAlpha;
  void main() {
    float d = length(gl_PointCoord - 0.5);
    float soft = smoothstep(0.5, 0.0, d);
    // A bright heart and a soft edge.
    float core = smoothstep(0.22, 0.0, d);
    gl_FragColor = vec4(mix(vColour, vec3(1.0), core * 0.5), soft * soft * vAlpha);
  }
`;

function createSpecks(
  streams: readonly Stream[],
  blending: Blending,
  seed: number,
  pxScale: { value: number },
) {
  const total = streams.reduce((sum, s) => sum + s.count, 0);
  const positions = new Float32Array(total * 3);
  const colours = new Float32Array(total * 3);
  const alphas = new Float32Array(total);
  const sizes = new Float32Array(total);
  const random = seededRandom(seed);

  interface Speck {
    stream: Stream;
    /** Where on the path it is at the moment its stream starts (0..1). */
    offset: number;
    speed: number;
    /** A small sideways nudge, so the specks are not in single file. */
    nudge: Vector3;
    sparkle: number;
  }
  const specks: Speck[] = [];
  for (const stream of streams) {
    for (let i = 0; i < stream.count; i += 1) {
      specks.push({
        stream,
        offset: (i + random() * 0.6) / stream.count, // evenly spread, with a little jitter
        speed: stream.speed * (0.85 + random() * 0.3),
        nudge: new Vector3(
          (random() - 0.5) * TUBE_RADIUS * 0.8,
          (random() - 0.5) * TUBE_RADIUS * 0.8,
          (random() - 0.5) * TUBE_RADIUS * 0.8,
        ),
        sparkle: random() * 20,
      });
    }
  }
  specks.forEach((speck, i) => (sizes[i] = speck.stream.size));

  const geometry = new BufferGeometry();
  const position = new BufferAttribute(positions, 3).setUsage(DynamicDrawUsage);
  const colour = new BufferAttribute(colours, 3).setUsage(DynamicDrawUsage);
  const alpha = new BufferAttribute(alphas, 1).setUsage(DynamicDrawUsage);
  geometry.setAttribute('position', position);
  geometry.setAttribute('aColour', colour);
  geometry.setAttribute('aAlpha', alpha);
  geometry.setAttribute('aSize', new BufferAttribute(sizes, 1));

  const targetScale = { value: 1 };
  const material = new ShaderMaterial({
    vertexShader: SPECK_VERTEX,
    fragmentShader: SPECK_FRAGMENT,
    uniforms: { uPxScale: pxScale, uTargetScale: targetScale },
    transparent: true,
    blending,
    depthWrite: false,
  });
  const points = new Points(geometry, material);
  // Specks are sized in screen pixels, so they must shrink with whatever they are drawn into.
  points.onBeforeRender = (renderer) => {
    const target = renderer.getRenderTarget();
    const scale = target ? target.height / renderer.domElement.height : 1;
    if (scale === targetScale.value) return;
    targetScale.value = scale;
    material.uniformsNeedUpdate = true;
  };
  points.frustumCulled = false; // the specks move; the geometry's own bounds would be stale
  points.renderOrder = 3; // after the glass tubes, so they glow through them

  function update(since: number) {
    specks.forEach((speck, i) => {
      const { stream } = speck;
      const running = since - stream.start;
      const gate = MathUtils.smoothstep(running / FLOW_RAMP_SECONDS, 0, 1);
      const progress = (speck.offset + (Math.max(running, 0) * speck.speed) / stream.length) % 1;
      const f = progress * (SAMPLES - 1e-6);
      const a = Math.floor(f) * 3;
      const t = f - Math.floor(f);
      const s = stream.samples;
      positions[i * 3] = s[a]! + (s[a + 3]! - s[a]!) * t + speck.nudge.x;
      positions[i * 3 + 1] = s[a + 1]! + (s[a + 4]! - s[a + 1]!) * t + speck.nudge.y;
      positions[i * 3 + 2] = s[a + 2]! + (s[a + 5]! - s[a + 2]!) * t + speck.nudge.z;

      const clear = MathUtils.smoothstep(progress, 0, CLEARS_BY);
      colours[i * 3] = stream.from.x + (stream.to.x - stream.from.x) * clear;
      colours[i * 3 + 1] = stream.from.y + (stream.to.y - stream.from.y) * clear;
      colours[i * 3 + 2] = stream.from.z + (stream.to.z - stream.from.z) * clear;

      const ends =
        MathUtils.smoothstep(progress, 0, 0.08) * (1 - MathUtils.smoothstep(progress, 0.9, 1));
      const twinkle = 0.78 + 0.22 * Math.sin(since * 4 + speck.sparkle);
      alphas[i] = gate * ends * twinkle;
    });
    position.needsUpdate = true;
    colour.needsUpdate = true;
    alpha.needsUpdate = true;
  }

  return { points, count: total, update };
}

// ---------- the machine ----------

export function createPurifier({
  letters,
  quality,
  camera,
  colours = DEFAULT_COLOURS,
}: PurifierOptions): Purifier {
  const group = new Group();
  group.name = 'purifier';

  // Fading in: every material here gets its opacity from `fade` each frame.
  const faded: Array<{ material: Material; opacity: number }> = [];
  const track = <T extends Material>(material: T, opacity = 1): T => {
    material.transparent = true;
    material.opacity = 0;
    faded.push({ material, opacity });
    return material;
  };

  const metal = track(new MeshStandardMaterial({ color: METAL, roughness: 0.45, metalness: 0.6 }));
  const trim = track(new MeshStandardMaterial({ color: TRIM, roughness: 0.35, metalness: 0.8 }));
  const face = track(
    new MeshStandardMaterial({ color: DARK_FACE, roughness: 0.5, metalness: 0.2 }),
  );
  const columnGlow = track(
    new MeshStandardMaterial({
      color: '#0f3d38',
      emissive: colours.glow,
      emissiveIntensity: 0.2,
      roughness: 0.3,
    }),
  );
  const lamp = track(
    new MeshStandardMaterial({
      color: '#103a33',
      emissive: CLEAR_WATER,
      emissiveIntensity: 0.1,
      roughness: 0.3,
    }),
  );
  const needle = track(new MeshStandardMaterial({ color: CLEAR_WATER, roughness: 0.4 }));
  const glass = track(
    new MeshStandardMaterial({
      color: '#cdf7f0',
      emissive: '#2f8f8a',
      emissiveIntensity: 0.25,
      roughness: 0.1,
      metalness: 0,
      envMapIntensity: 1.5,
      depthWrite: false, // transparent glass: what is behind it still draws
    }),
    TUBE_OPACITY,
  );

  // ---- where the tubes go ----

  const ports = letters.map((letter) => {
    const outline = outlineOf(letter.shapes, 12, letter.centre);
    const port = footPort(outline);
    // Where each tank stands.
    return {
      local: port,
      world: { x: letter.mesh.position.x + port.x, y: letter.mesh.position.y + port.y },
    };
  });
  const plan = planPipes(ports.map((p) => p.world));

  const bodyWidth = plan.manifoldWidth + BODY_MARGIN;
  const bodyTop = plan.manifoldY - MANIFOLD_HEIGHT;
  const bodyMiddle = bodyTop - BODY_HEIGHT / 2;

  // ---- the machine ----

  const add = (geometry: BufferGeometry, material: Material, x: number, y: number, z = 0) => {
    const mesh = new Mesh(geometry, material);
    mesh.position.set(x, y, z);
    group.add(mesh);
    return mesh;
  };

  add(
    new BoxGeometry(plan.manifoldWidth + 1.2, MANIFOLD_HEIGHT, MANIFOLD_DEPTH),
    trim,
    0,
    plan.manifoldY - MANIFOLD_HEIGHT / 2,
  );
  add(new BoxGeometry(bodyWidth, BODY_HEIGHT, BODY_DEPTH), metal, 0, bodyMiddle);

  // Three filter columns standing on the front of the body, each with a glowing window.
  const columnHeight = BODY_HEIGHT - 0.3;
  const columnX = bodyWidth * 0.31;
  const columnZ = BODY_DEPTH / 2;
  for (const x of [-columnX, 0, columnX]) {
    add(new CylinderGeometry(0.85, 0.85, columnHeight, 24), metal, x, bodyMiddle, columnZ);
    add(
      new CylinderGeometry(0.87, 0.87, columnHeight * 0.6, 24),
      columnGlow,
      x,
      bodyMiddle,
      columnZ,
    );
    for (const side of [-1, 1]) {
      add(
        new CylinderGeometry(0.95, 0.95, 0.15, 24),
        trim,
        x,
        bodyMiddle + (side * columnHeight) / 2,
        columnZ,
      );
    }
  }

  // Two dials between the columns; their needles drift slowly.
  const needles: Array<{ pivot: Group; base: number; phase: number }> = [];
  [-1, 1].forEach((side, i) => {
    const x = side * columnX * 0.5;
    const dial = add(
      new CylinderGeometry(0.34, 0.34, 0.1, 20).rotateX(Math.PI / 2),
      face,
      x,
      bodyMiddle + 0.25,
      BODY_DEPTH / 2 + 0.05,
    );
    const pivot = new Group();
    pivot.position.z = 0.06;
    const hand = new Mesh(new BoxGeometry(0.04, 0.26, 0.03), needle);
    hand.position.y = 0.11;
    pivot.add(hand);
    dial.add(pivot);
    needles.push({ pivot, base: side * 0.5, phase: i * 2.1 });
  });

  // The indicator lamp, top right of the body.
  const lampX = bodyWidth / 2 - 0.6;
  const lampY = bodyTop - 0.45;
  add(
    new CylinderGeometry(0.3, 0.3, 0.12, 20).rotateX(Math.PI / 2),
    trim,
    lampX,
    lampY,
    BODY_DEPTH / 2 + 0.03,
  );
  const bulb = add(new SphereGeometry(0.2, 16, 12), lamp, lampX, lampY, BODY_DEPTH / 2 + 0.1);
  bulb.name = 'lamp';
  bulb.layers.enable(GLOW_LAYER);

  // ---- the tubes ----

  const tubeGeometry: BufferGeometry[] = [];
  const stubGeometry = new CylinderGeometry(STUB_RADIUS, STUB_RADIUS, STUB_HEIGHT, 12);
  const collarGeometry = new CylinderGeometry(COLLAR_RADIUS, COLLAR_RADIUS, COLLAR_HEIGHT, 16);
  /** What stretches in each pipe: its glass, and the metal fittings at its two ends. */
  const stretchy: Array<{
    glass: ReturnType<typeof createSwellingTube>;
    fittings: Array<{ mesh: Mesh; at: number; radius: number; height: number }>;
  }> = [];
  const pipes: Pipe[] = plan.routes.map((route, index) => {
    const curve = curveThrough(route);
    const geometry = new TubeGeometry(
      curve,
      TUBE_SEGMENTS[quality],
      TUBE_RADIUS,
      TUBE_SIDES[quality],
      false,
    );
    tubeGeometry.push(geometry);
    const tube = new Mesh(geometry, glass);
    tube.renderOrder = 2;
    group.add(tube);
    // A small fitting where the tube leaves the manifold...
    const stub = add(stubGeometry, trim, route[0]!.x, plan.manifoldY + 0.03);
    stub.name = 'stub';
    // ...and a collar on the letter's foot. It is a child of the letter, so it moves with it.
    const collar = new Mesh(collarGeometry, trim);
    collar.name = 'collar';
    collar.position.set(ports[index]!.local.x, ports[index]!.local.y - COLLAR_HEIGHT / 2, 0);
    letters[index]!.mesh.add(collar);
    const length = curve.getLength();
    stretchy.push({
      glass: createSwellingTube(geometry, curve, TUBE_SEGMENTS[quality]),
      fittings: [
        { mesh: stub, at: 0.03, radius: STUB_RADIUS, height: STUB_HEIGHT },
        // The tube ends `TUBE_TUCK` below the foot, and the collar hangs from the foot.
        {
          mesh: collar,
          at: length + TUBE_TUCK - COLLAR_HEIGHT / 2,
          radius: COLLAR_RADIUS,
          height: COLLAR_HEIGHT,
        },
      ],
    });
    return { letter: index, port: ports[index]!.local, curve, length };
  });

  // ---- the intake ----

  const intakeY = bodyMiddle - 0.1;
  const bodyRight = bodyWidth / 2;
  const intakePipe = curveThrough([
    new Vector3(bodyRight - 0.1, intakeY, 0),
    new Vector3(bodyRight + 1.5, intakeY, 0),
    new Vector3(bodyRight + 3.2, intakeY + 0.35, 0),
  ]);
  const intakeGeometry = new TubeGeometry(
    intakePipe,
    TUBE_SEGMENTS[quality],
    INTAKE_RADIUS,
    TUBE_SIDES[quality],
    false,
  );
  const intakeTube = new Mesh(intakeGeometry, glass);
  intakeTube.renderOrder = 2;
  group.add(intakeTube);
  const intakeEnd = intakePipe.getPoint(1);
  const intakeDirection = intakePipe.getTangent(1);
  // A funnel mouth, wide end out into the ocean.
  const mouthGeometry = new CylinderGeometry(0.5, INTAKE_RADIUS, 0.7, 20, 1, true).rotateZ(
    -Math.PI / 2,
  );
  const mouthMaterial = track(
    new MeshStandardMaterial({
      color: METAL,
      roughness: 0.45,
      metalness: 0.6,
      side: DoubleSide, // an open funnel, seen from both sides
    }),
  );
  const mouth = add(
    mouthGeometry,
    mouthMaterial,
    intakeEnd.x + intakeDirection.x * 0.3,
    intakeEnd.y + intakeDirection.y * 0.3,
  );
  mouth.rotation.z = Math.atan2(intakeDirection.y, intakeDirection.x);

  // The murky water's path: from out in the ocean, into the funnel, back along the pipe.
  const intake = curveThrough([
    new Vector3(intakeEnd.x + 3.6, intakeEnd.y + 1.3, 0.15),
    new Vector3(intakeEnd.x + 2.0, intakeEnd.y + 0.6, 0.05),
    new Vector3(intakeEnd.x + 0.7, intakeEnd.y + 0.15, 0),
    intakePipe.getPoint(1),
    intakePipe.getPoint(0.5),
    intakePipe.getPoint(0),
  ]);

  // ---- the specks of water ----

  const pxScale = { value: 1 };
  const counts = FLOW_COUNT[quality];
  const clean: Stream[] = pipes.map((pipe) => ({
    ...sampleCurve(pipe.curve),
    start: pipe.letter * FILL_STAGGER,
    speed: TUBE_SPEED,
    count: counts.perTube,
    from: srgb(CLOUDY_WATER),
    to: srgb(CLEAR_WATER),
    size: SPECK_SIZE,
  }));
  const murky: Stream[] = [
    {
      ...sampleCurve(intake),
      start: 0,
      speed: INTAKE_SPEED,
      count: counts.intake,
      from: srgb(MURKY_WATER),
      to: srgb(MURKY_WATER),
      size: MURKY_SIZE,
    },
  ];
  // Clean water glows (added to what is behind it); murky water is dull and covers it instead.
  const cleanSpecks = createSpecks(clean, AdditiveBlending, 70, pxScale);
  const murkySpecks = createSpecks(murky, NormalBlending, 71, pxScale);
  cleanSpecks.points.name = 'clean-water';
  murkySpecks.points.name = 'murky-water';
  cleanSpecks.points.layers.enable(GLOW_LAYER); // murky water does not shine
  group.add(cleanSpecks.points, murkySpecks.points);

  let started: number | undefined;
  let fadedIn = false;

  return {
    group,
    pipes,
    intake,
    specks: cleanSpecks.count + murkySpecks.count,

    update(elapsed) {
      started ??= elapsed;
      const since = elapsed - started;
      const fade = MathUtils.smoothstep(since / FADE_SECONDS, 0, 1);
      for (const { material, opacity } of faded) material.opacity = opacity * fade;
      if (fade >= 1 && !fadedIn) {
        // Fully in: the solid parts can go back to being drawn as plain opaque objects.
        fadedIn = true;
        for (const { material, opacity } of faded) {
          if (opacity === 1) {
            material.transparent = false;
            material.needsUpdate = true;
          }
        }
      }

      const power = MathUtils.smoothstep(since / POWER_SECONDS, 0, 1);
      lamp.emissiveIntensity = 0.1 + power * (1.1 + 0.35 * Math.sin(elapsed * 3));
      columnGlow.emissiveIntensity = 0.2 + power * (0.7 + 0.15 * Math.sin(elapsed * 1.7));
      for (const n of needles)
        n.pivot.rotation.z = n.base + Math.sin(elapsed * 0.7 + n.phase) * 0.3;

      cleanSpecks.update(since);
      murkySpecks.update(since);
    },

    swell(bulges) {
      stretchy.forEach(({ glass: tube, fittings }, index) => {
        const here = bulges.filter((bulge) => bulge.pipe === index);
        tube.apply(here);
        for (const fitting of fittings) {
          const radius = radiusAt(
            here,
            fitting.at,
            fitting.radius,
            FITTING_ROOM,
            fitting.height / 2,
          );
          const wider = radius / fitting.radius;
          fitting.mesh.scale.set(wider, 1, wider);
        }
      });
    },

    resize({ height, pixelRatio }) {
      // How many pixels one scene unit covers at distance 1 from the camera.
      pxScale.value = (height * pixelRatio) / (2 * Math.tan(MathUtils.degToRad(camera.fov / 2)));
    },
  };
}
