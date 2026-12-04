import { CanvasTexture, SRGBColorSpace } from 'three';
import { LOGO_SHAPES, PYTHON_SNAKES } from './logo-paths';

/**
 * The swimmers' faces (Amendment 4, step 9b): every skill's logo, drawn once into one small
 * picture (an "atlas") that all the swimmers share, so they stay a single draw however many
 * there are.
 *
 *  - Logos with a solid shape (Python's two snakes, Docker's whale, Redis) swim as themselves,
 *    with a pale rim and a dark edge so they stand out against the water.
 *  - Logos made of fine lines sit on a solid badge in their brand colour, or they would blur
 *    away at swimmer size.
 *  - A skill with no logo (SQL) gets a badge with a database drum and its name.
 */

/** Each logo has a square cell this many pixels across... */
export const CELL = 128;
/** ...and fills this much of it; the rest is a margin, so cells never bleed into each other. */
export const INNER = 112;
export const COLUMNS = 4;

export interface LogoStyle {
  /**
   * - `shape`: the logo itself is the swimmer.
   * - `badge`: the logo in `ink` on a rounded square of `ground`.
   * - `square`: a logo that is already a square with its letters cut out; `ground` shows through.
   * - `drum`: no logo exists; a database drum and the name.
   */
  kind: 'shape' | 'badge' | 'square' | 'drum';
  ground: string;
  ink: string;
  /** The colour of the tail. */
  tail: string;
}

const WHITE = '#ffffff';
const DARK = '#1b2329';

const brand = (name: string) => LOGO_SHAPES[name]!.brand;
const shape = (colour: string): LogoStyle => ({
  kind: 'shape',
  ground: colour,
  ink: colour,
  tail: colour,
});
const badge = (ground: string, ink: string): LogoStyle => ({
  kind: 'badge',
  ground,
  ink,
  tail: ground,
});

export const LOGO_STYLES: Readonly<Record<string, LogoStyle>> = {
  // Two colours of its own: see `PYTHON_COLOURS`.
  Python: shape(brand('Python')),
  Docker: shape(brand('Docker')),
  Redis: shape(brand('Redis')),
  JavaScript: {
    kind: 'square',
    ground: '#000000',
    ink: brand('JavaScript'),
    tail: brand('JavaScript'),
  },
  TypeScript: {
    kind: 'square',
    ground: WHITE,
    ink: brand('TypeScript'),
    tail: brand('TypeScript'),
  },
  Java: badge(WHITE, brand('Java')),
  R: badge(WHITE, brand('R')),
  Bash: badge(DARK, brand('Bash')),
  'Node.js': badge(DARK, brand('Node.js')),
  React: badge(DARK, brand('React')),
  PostgreSQL: badge(brand('PostgreSQL'), WHITE),
  Pandas: badge(brand('Pandas'), WHITE),
  NumPy: badge(brand('NumPy'), WHITE),
  Linux: badge(brand('Linux'), '#000000'),
  SQL: { kind: 'drum', ground: '#475569', ink: WHITE, tail: '#475569' },
};

/** The upper snake is blue and the lower one yellow, as in Python's own logo. */
export const PYTHON_COLOURS = ['#3776ab', '#ffd43b'] as const;

/** A skill nobody has styled still gets a face: its name on a plain badge. */
export const styleFor = (name: string): LogoStyle =>
  LOGO_STYLES[name] ?? { kind: 'drum', ground: '#475569', ink: WHITE, tail: '#475569' };

// ---------- drawing ----------

/** The parts of a 2D canvas context the logos are drawn with. */
export type LogoContext = Pick<
  CanvasRenderingContext2D,
  | 'save'
  | 'restore'
  | 'translate'
  | 'scale'
  | 'beginPath'
  | 'roundRect'
  | 'ellipse'
  | 'rect'
  | 'fill'
  | 'stroke'
  | 'clip'
  | 'fillText'
  | 'fillStyle'
  | 'strokeStyle'
  | 'lineWidth'
  | 'lineJoin'
  | 'font'
  | 'textAlign'
  | 'textBaseline'
>;

export type MakePath = (d: string) => Path2D;

const RIM = '#f4fbfa';
const EDGE = '#04181f';

/** A rounded square filling the cell's inner area, with the dark edge and pale rim round it. */
function plate(context: LogoContext, colour: string) {
  const half = INNER / 2;
  context.beginPath();
  context.roundRect(-half, -half, INNER, INNER, 24);
  context.lineWidth = 12;
  context.strokeStyle = EDGE;
  context.stroke();
  context.lineWidth = 7;
  context.strokeStyle = RIM;
  context.stroke();
  context.fillStyle = colour;
  context.fill();
}

/** Puts the 24 x 24 box the paths are drawn in over the middle of the cell, `size` pixels across. */
function iconSpace(context: LogoContext, size: number) {
  context.scale(size / 24, size / 24);
  context.translate(-12, -12);
}

function drawDrum(context: LogoContext, name: string, style: LogoStyle) {
  plate(context, style.ground);
  context.strokeStyle = style.ink;
  context.lineWidth = 7;
  // The drum: a lid, two sides and two bands.
  context.beginPath();
  context.ellipse(0, -34, 28, 10, 0, 0, Math.PI * 2);
  context.stroke();
  for (const y of [-18, -2]) {
    context.beginPath();
    context.ellipse(0, y, 28, 10, 0, 0, Math.PI);
    context.stroke();
  }
  context.beginPath();
  context.rect(-28, -34, 0.01, 32);
  context.rect(28, -34, 0.01, 32);
  context.stroke();
  context.fillStyle = style.ink;
  context.font = `800 ${name.length > 3 ? 22 : 34}px system-ui, sans-serif`;
  context.textAlign = 'center';
  context.textBaseline = 'middle';
  context.fillText(name, 0, 33);
}

/** Draws one logo centred on (0, 0), filling the inner part of a cell. */
export function drawLogo(context: LogoContext, name: string, makePath: MakePath) {
  const style = styleFor(name);
  const logo = LOGO_SHAPES[name];
  context.save();
  context.lineJoin = 'round';
  if (style.kind === 'drum' || !logo) {
    drawDrum(context, name, style);
  } else if (style.kind === 'badge') {
    plate(context, style.ground);
    iconSpace(context, INNER * 0.74);
    context.fillStyle = style.ink;
    context.fill(makePath(logo.path));
  } else if (style.kind === 'square') {
    plate(context, style.ground);
    // The logo has sharp corners: keep them inside the plate's rounded ones.
    context.clip();
    iconSpace(context, INNER);
    context.fillStyle = style.ink;
    context.fill(makePath(logo.path));
  } else {
    const size = INNER * 0.94;
    iconSpace(context, size);
    const whole = makePath(logo.path);
    // Line widths are in the path's own units here, so scale them back from pixels.
    const unit = 24 / size;
    context.lineWidth = 13 * unit;
    context.strokeStyle = EDGE;
    context.stroke(whole);
    context.lineWidth = 8 * unit;
    context.strokeStyle = RIM;
    context.stroke(whole);
    if (name === 'Python') {
      PYTHON_SNAKES.forEach((snake, index) => {
        context.fillStyle = PYTHON_COLOURS[index]!;
        context.fill(makePath(snake));
      });
    } else {
      context.fillStyle = style.ink;
      context.fill(whole);
    }
  }
  context.restore();
}

// ---------- the atlas ----------

export interface LogoAtlas {
  readonly texture: CanvasTexture;
  /** The size of one cell in texture coordinates. */
  readonly cellSize: readonly [number, number];
  /** The lower-left corner of a skill's cell in texture coordinates. */
  cellFor(name: string): readonly [number, number];
}

export interface AtlasOptions {
  createCanvas?: () => HTMLCanvasElement;
  makePath?: MakePath;
}

/**
 * Draws the logos of these skills into one texture. Where the browser cannot draw paths (tests,
 * very old browsers) the picture stays blank rather than failing.
 */
export function createLogoAtlas(
  names: readonly string[],
  { createCanvas = () => document.createElement('canvas'), makePath }: AtlasOptions = {},
): LogoAtlas {
  const unique = [...new Set(names)];
  const rows = Math.max(1, Math.ceil(unique.length / COLUMNS));
  const canvas = createCanvas();
  canvas.width = COLUMNS * CELL;
  canvas.height = rows * CELL;

  const path: MakePath | undefined =
    makePath ?? (typeof Path2D === 'undefined' ? undefined : (d) => new Path2D(d));
  const context = path ? canvas.getContext('2d') : null;
  if (context && path) {
    unique.forEach((name, index) => {
      context.save();
      context.translate(
        (index % COLUMNS) * CELL + CELL / 2,
        Math.floor(index / COLUMNS) * CELL + CELL / 2,
      );
      drawLogo(context, name, path);
      context.restore();
    });
  }

  const texture = new CanvasTexture(canvas);
  texture.colorSpace = SRGBColorSpace;
  texture.anisotropy = 4;

  return {
    texture,
    cellSize: [1 / COLUMNS, 1 / rows],
    cellFor(name) {
      const index = Math.max(unique.indexOf(name), 0);
      // Texture coordinates start at the bottom, the canvas at the top.
      return [(index % COLUMNS) / COLUMNS, 1 - (Math.floor(index / COLUMNS) + 1) / rows];
    },
  };
}
