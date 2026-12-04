import {
  DirectionalLight,
  EdgesGeometry,
  ExtrudeGeometry,
  Group,
  LineBasicMaterial,
  LineSegments,
  MathUtils,
  Mesh,
  MeshPhysicalMaterial,
  type Shape,
} from 'three';
import type { Font } from './font';
import { DEFAULT_TANK, createLetterWater, type LetterWater, type TankColours } from './water';

/**
 * The letter tanks (Amendment 4, module 3): the name as thick glass letters, one tank per letter.
 *
 *  - Each letter is the font's own outline, extruded straight back with square edges, like a tank
 *    (building it here, not with three.js's `TextGeometry`, keeps each letter's flat outline, which
 *    module 6 needs to keep fish inside the letter).
 *  - The glass is a physical material with real refraction on desktops; tablets get plain
 *    see-through glass (no `transmission`, which costs an extra render pass).
 *  - The letters are built once at a fixed size, and the whole name is scaled and moved to fill a
 *    box (the box the HTML name occupies), so a resize costs three assignments, not new geometry.
 *
 * The water inside each tank lives in `water.ts` (module 4); the fish are module 5.
 */

/**
 * Cap height is about 1.22 of this (the font is stretched upwards). The name is built at this size
 * and scaled to fit later; the size keeps the whole name about 45 units wide, which the fish and
 * the pipes are measured against.
 */
export const LETTER_SIZE = 6;
/** How far each letter is extruded (front to back): deep, so each one reads as a block of a tank. */
export const LETTER_DEPTH = 1.2;
/** Space between neighbouring tanks. The HTML name gets the same as `letter-spacing`. */
export const LETTER_GAP = 0.11 * LETTER_SIZE;
/** Distance between the baselines of two lines of the name. */
export const LINE_PITCH = 1.45 * LETTER_SIZE;
/** The glass fades in over this many seconds. */
export const REVEAL_SECONDS = 0.9;

/** How elaborate the glass is. Chosen from the screen width: see `glassQualityFor`. */
export type GlassQuality = 'high' | 'low';
export const glassQualityFor = (width: number): GlassQuality => (width >= 1024 ? 'high' : 'low');

/** How smooth the curved letters are. */
const GEOMETRY_DETAIL = {
  high: { curveSegments: 12 },
  low: { curveSegments: 6 },
} as const;

/** The bright outline that traces each tank, so the letters stay crisp against the water. */
const EDGE_COLOUR = '#c9f6f2';
const EDGE_OPACITY = { high: 0.7, low: 0.55 } as const;

/**
 * A faint glow in the glass itself, so the part of a tank above its water is still readable. The
 * water carries the colour now; this only keeps the empty glass from vanishing.
 */
const GLOW_COLOUR = '#2f8f8a';
const GLOW_INTENSITY = 0.35;

/** What the glass looks like at full strength. */
const GLASS_OPACITY = { high: 1, low: 0.4 } as const;

export function createGlassMaterial(quality: GlassQuality): MeshPhysicalMaterial {
  if (quality === 'high') {
    return new MeshPhysicalMaterial({
      color: '#d6f2f0',
      transmission: 1, // see-through, with the water bending behind it
      thickness: 0.8,
      ior: 1.4,
      roughness: 0.03,
      metalness: 0,
      attenuationColor: '#6fd6cc', // a thin teal tint that grows with the glass's thickness
      attenuationDistance: 14,
      envMapIntensity: 2,
      emissive: GLOW_COLOUR,
      emissiveIntensity: GLOW_INTENSITY,
      transparent: true, // only so the fade-in can change the opacity
      opacity: 0,
      // The fish are drawn after the glass, sharp, on top of it. If the glass wrote depth they
      // would fail the depth test against its front and vanish.
      depthWrite: false,
    });
  }
  return new MeshPhysicalMaterial({
    color: '#bfe6ea',
    ior: 1.4,
    roughness: 0.08,
    metalness: 0,
    envMapIntensity: 1.5,
    emissive: GLOW_COLOUR,
    emissiveIntensity: GLOW_INTENSITY,
    transparent: true,
    opacity: 0,
    depthWrite: false, // as above: the fish are drawn on top
  });
}

// ---------- fitting the name into a box ----------

/** An area in scene units: its centre and its size. */
export interface WorldBox {
  cx: number;
  cy: number;
  width: number;
  height: number;
}

/** An area on screen in CSS pixels, measured from the canvas's top-left corner. */
export interface PixelBox {
  left: number;
  top: number;
  width: number;
  height: number;
}

/** Turns a box on screen into a box in the scene, on the plane the letters sit on. */
export function boxToWorld(
  box: PixelBox,
  canvas: { width: number; height: number },
  visible: { width: number; height: number },
): WorldBox {
  const unitsPerPixel = visible.width / Math.max(canvas.width, 1);
  return {
    cx: (box.left + box.width / 2 - canvas.width / 2) * unitsPerPixel,
    cy: (canvas.height / 2 - (box.top + box.height / 2)) * unitsPerPixel,
    width: box.width * unitsPerPixel,
    height: box.height * unitsPerPixel,
  };
}

/** The box to use when the page cannot say where the HTML name is: the middle of the screen. */
export function fallbackBox(visible: { width: number; height: number }): WorldBox {
  return { cx: 0, cy: 0, width: visible.width * 0.8, height: visible.height * 0.4 };
}

/** The biggest uniform scale at which a block of this size fits inside the box. */
export function fitScale(block: { width: number; height: number }, box: WorldBox): number {
  return Math.min(box.width / block.width, box.height / block.height);
}

// ---------- the tanks ----------

export interface LetterTank {
  readonly char: string;
  /** Which line of the name (0 = first). */
  readonly line: number;
  /** Position within its line. */
  readonly index: number;
  /** The flat outline of the letter, with its holes (for module 6's fish containment). */
  readonly shapes: Shape[];
  /** Where the letter's middle was in the font's own space; the glass and water are centred on it. */
  readonly centre: { readonly x: number; readonly y: number };
  readonly mesh: Mesh;
  /** The water inside this tank. */
  readonly water: LetterWater;
}

export interface TanksOptions {
  font: Font;
  /** The name, one entry per line, e.g. ['Oluwasemilore', 'Odusola']. */
  lines: string[];
  quality: GlassQuality;
  /** The colours of the water in the tanks. Defaults to the tokens' own values. */
  colours?: TankColours;
}

export interface Tanks {
  readonly group: Group;
  readonly letters: readonly LetterTank[];
  /** The glass every tank is made of (a different one after `simplify`). */
  readonly material: MeshPhysicalMaterial;
  /** The outline material shared by every tank. */
  readonly edgeMaterial: LineBasicMaterial;
  /** The size of the whole name before it is scaled to fit (scene units). */
  readonly block: { width: number; height: number };
  /** Scale and place the name so it fills `box`. */
  layout(box: WorldBox): void;
  /** Call every frame. */
  update(elapsed: number): void;
  /** Swap the refracting glass for the plain kind, for a machine that cannot keep up. */
  simplify(): void;
}

export function createTanks({ font, lines, quality, colours = DEFAULT_TANK }: TanksOptions): Tanks {
  const group = new Group();
  group.name = 'tanks';
  let glass = quality;
  let material = createGlassMaterial(glass);
  const edgeMaterial = new LineBasicMaterial({
    color: EDGE_COLOUR,
    transparent: true,
    opacity: 0,
  });
  const detail = GEOMETRY_DETAIL[quality];
  const resolution = font.data.resolution;

  // One light for glints; the rest of the look comes from the reflection map (`scene.environment`).
  const light = new DirectionalLight(0xffffff, 1.6);
  light.position.set(-8, 14, 20);
  group.add(light);

  // Lay every letter out at natural size, remembering where its centre is.
  interface Placed {
    char: string;
    line: number;
    index: number;
    shapes: Shape[];
    geometry: ExtrudeGeometry;
    /** Where the letter's middle was before it was centred on itself (its water needs it too). */
    own: { x: number; y: number };
    cx: number;
    cy: number;
  }
  const placed: Placed[] = [];
  lines.forEach((text, line) => {
    let x = 0;
    [...text].forEach((char, index) => {
      const glyph = font.data.glyphs[char];
      const advance = ((glyph?.ha ?? 0.5 * resolution) * LETTER_SIZE) / resolution;
      if (char !== ' ' && glyph) {
        const shapes = font.generateShapes(char, LETTER_SIZE);
        const geometry = new ExtrudeGeometry(shapes, {
          depth: LETTER_DEPTH,
          bevelEnabled: false, // square edges: one clean line at the front and one at the back
          curveSegments: detail.curveSegments,
        });
        geometry.computeBoundingBox();
        const box = geometry.boundingBox!;
        // Centre the geometry on itself, so the letter's position is its middle.
        const cx = (box.min.x + box.max.x) / 2;
        const cy = (box.min.y + box.max.y) / 2;
        const cz = (box.min.z + box.max.z) / 2;
        geometry.translate(-cx, -cy, -cz);
        placed.push({
          char,
          line,
          index,
          shapes,
          geometry,
          own: { x: cx, y: cy },
          cx: x + cx,
          cy: -line * LINE_PITCH + cy,
        });
      }
      x += advance + LETTER_GAP;
    });
  });

  // Centre every line on its own, so a short line sits under the middle of a long one.
  lines.forEach((_text, line) => {
    const row = placed.filter((p) => p.line === line);
    if (!row.length) return;
    const left = Math.min(...row.map((p) => p.cx + p.geometry.boundingBox!.min.x));
    const right = Math.max(...row.map((p) => p.cx + p.geometry.boundingBox!.max.x));
    for (const p of row) p.cx -= (left + right) / 2;
  });

  // The block's extent, to centre it and to know how big it is.
  let minX = Infinity;
  let maxX = -Infinity;
  let minY = Infinity;
  let maxY = -Infinity;
  for (const p of placed) {
    p.geometry.computeBoundingBox();
    const half = p.geometry.boundingBox!;
    minX = Math.min(minX, p.cx + half.min.x);
    maxX = Math.max(maxX, p.cx + half.max.x);
    minY = Math.min(minY, p.cy + half.min.y);
    maxY = Math.max(maxY, p.cy + half.max.y);
  }
  const block = placed.length
    ? { width: maxX - minX, height: maxY - minY }
    : { width: 1, height: 1 };
  const centreX = (minX + maxX) / 2;
  const centreY = (minY + maxY) / 2;

  const letters: LetterTank[] = [];
  for (const p of placed) {
    const mesh = new Mesh(p.geometry, material);
    const x = p.cx - centreX;
    const y = p.cy - centreY;
    mesh.position.set(x, y, 0);
    mesh.name = `tank-${p.line}-${p.index}-${p.char}`;
    mesh.add(new LineSegments(new EdgesGeometry(p.geometry, 25), edgeMaterial));
    // The water inside, filled to a level a little different for every letter.
    const water = createLetterWater({
      shapes: p.shapes,
      depth: LETTER_DEPTH,
      curveSegments: detail.curveSegments,
      centre: p.own,
      index: letters.length,
      colours,
    });
    mesh.add(water.front, water.back);
    group.add(mesh);
    letters.push({
      char: p.char,
      line: p.line,
      index: p.index,
      shapes: p.shapes,
      centre: p.own,
      mesh,
      water,
    });
  }

  let started: number | undefined;

  return {
    group,
    letters,
    get material() {
      return material;
    },
    edgeMaterial,
    block,

    layout(box) {
      group.scale.setScalar(fitScale(block, box));
      group.position.set(box.cx, box.cy, 0);
    },

    update(elapsed) {
      started ??= elapsed;
      const reveal = MathUtils.smoothstep((elapsed - started) / REVEAL_SECONDS, 0, 1);
      material.opacity = GLASS_OPACITY[glass] * reveal;
      edgeMaterial.opacity = EDGE_OPACITY[glass] * reveal;
      // The letters themselves stand still (Daniel, step 9a); only the water in them moves.
      for (const letter of letters) letter.water.update(elapsed, elapsed - started);
    },

    simplify() {
      if (glass === 'low') return;
      // How far the letters have faded in carries over to the new glass.
      const reveal = material.opacity / GLASS_OPACITY[glass];
      glass = 'low';
      const plain = createGlassMaterial(glass);
      plain.opacity = GLASS_OPACITY[glass] * reveal;
      for (const letter of letters) letter.mesh.material = plain;
      material.dispose();
      material = plain;
    },
  };
}
