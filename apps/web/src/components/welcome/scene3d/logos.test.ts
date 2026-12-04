import { SRGBColorSpace } from 'three';
import { describe, expect, it, vi } from 'vitest';
import { FISH_PICKS } from '../fish-layout';
import { LOGO_SHAPES, PYTHON_SNAKES } from './logo-paths';
import {
  CELL,
  COLUMNS,
  LOGO_STYLES,
  PYTHON_COLOURS,
  createLogoAtlas,
  drawLogo,
  styleFor,
  type LogoContext,
} from './logos';

/** A canvas context that only remembers what was drawn. */
function recorder() {
  const fills: Array<{ colour: string; path?: string }> = [];
  const texts: string[] = [];
  const places: Array<[number, number]> = [];
  const context = {
    fillStyle: '',
    strokeStyle: '',
    lineWidth: 0,
    lineJoin: 'miter',
    font: '',
    textAlign: 'left',
    textBaseline: 'top',
    save: vi.fn(),
    restore: vi.fn(),
    translate: vi.fn((x: number, y: number) => places.push([x, y])),
    scale: vi.fn(),
    beginPath: vi.fn(),
    roundRect: vi.fn(),
    ellipse: vi.fn(),
    rect: vi.fn(),
    stroke: vi.fn(),
    clip: vi.fn(),
    fill: vi.fn((path?: unknown) =>
      fills.push({ colour: context.fillStyle, path: path as string | undefined }),
    ),
    fillText: vi.fn((text: string) => texts.push(text)),
  };
  return { context: context as unknown as LogoContext, fills, texts, places };
}
/** Stands in for `new Path2D(d)`: the path is just its text. */
const makePath = (d: string) => d as unknown as Path2D;

describe('logo shapes', () => {
  it('has a shape and a brand colour for every skill that can swim, except SQL (which has none)', () => {
    for (const name of FISH_PICKS) {
      if (name === 'SQL') expect(LOGO_SHAPES[name]).toBeUndefined();
      else {
        expect(LOGO_SHAPES[name]!.path.startsWith('M'), name).toBe(true);
        expect(LOGO_SHAPES[name]!.brand).toMatch(/^#[0-9A-F]{6}$/i);
      }
    }
  });

  it("splits Python's logo into its two snakes, which together are the whole of it", () => {
    for (const snake of PYTHON_SNAKES) expect(snake.startsWith('M')).toBe(true);
    const whole = LOGO_SHAPES.Python!.path;
    expect(whole.startsWith(PYTHON_SNAKES[0])).toBe(true);
    expect(whole.endsWith(PYTHON_SNAKES[1].slice('M18.418 6.119'.length))).toBe(true);
  });
});

describe('LOGO_STYLES', () => {
  it('puts the fine-lined logos on badges and lets the solid ones swim as themselves', () => {
    for (const name of ['React', 'PostgreSQL', 'Pandas', 'Linux', 'Node.js', 'Bash', 'Java'])
      expect(LOGO_STYLES[name]!.kind, name).toBe('badge');
    for (const name of ['Python', 'Docker', 'Redis'])
      expect(LOGO_STYLES[name]!.kind, name).toBe('shape');
  });

  it("keeps the brands' own colours", () => {
    expect(LOGO_STYLES.JavaScript!.ink).toBe(LOGO_SHAPES.JavaScript!.brand);
    expect(LOGO_STYLES.TypeScript!.ink).toBe(LOGO_SHAPES.TypeScript!.brand);
    expect(LOGO_STYLES.React!.ink).toBe(LOGO_SHAPES.React!.brand);
    expect(LOGO_STYLES.PostgreSQL!.ground).toBe(LOGO_SHAPES.PostgreSQL!.brand);
  });

  it('gives a skill nobody styled a badge with its name', () => {
    expect(styleFor('Fortran').kind).toBe('drum');
    const { context, texts } = recorder();
    drawLogo(context, 'Fortran', makePath);
    expect(texts).toEqual(['Fortran']);
  });
});

describe('drawLogo', () => {
  it('draws Python as a blue snake and a yellow one', () => {
    const { context, fills } = recorder();
    drawLogo(context, 'Python', makePath);
    expect(fills).toEqual([
      { colour: PYTHON_COLOURS[0], path: PYTHON_SNAKES[0] },
      { colour: PYTHON_COLOURS[1], path: PYTHON_SNAKES[1] },
    ]);
  });

  it('draws a badge: its ground first, then the logo in its ink', () => {
    const { context, fills } = recorder();
    drawLogo(context, 'React', makePath);
    expect(fills.map((f) => f.colour)).toEqual([LOGO_STYLES.React!.ground, LOGO_STYLES.React!.ink]);
    expect(fills[1]!.path).toBe(LOGO_SHAPES.React!.path);
  });

  it("rounds off a square logo's corners with the plate it sits on", () => {
    const { context, fills } = recorder();
    drawLogo(context, 'JavaScript', makePath);
    expect(context.clip).toHaveBeenCalledTimes(1);
    expect(fills.map((f) => f.colour)).toEqual(['#000000', LOGO_STYLES.JavaScript!.ink]);
  });

  it('draws SQL as a database drum with its name', () => {
    const { context, texts } = recorder();
    drawLogo(context, 'SQL', makePath);
    expect(texts).toEqual(['SQL']);
  });
});

describe('createLogoAtlas', () => {
  const names = ['Python', 'JavaScript', 'SQL', 'R', 'Docker', 'Python'];

  it('gives each skill one cell, in rows of four', () => {
    const atlas = createLogoAtlas(names);
    const image = atlas.texture.image as HTMLCanvasElement;
    expect([image.width, image.height]).toEqual([COLUMNS * CELL, 2 * CELL]);
    expect(atlas.cellSize).toEqual([0.25, 0.5]);
    expect(atlas.cellFor('Python')).toEqual([0, 0.5]); // top left
    expect(atlas.cellFor('R')).toEqual([0.75, 0.5]);
    expect(atlas.cellFor('Docker')).toEqual([0, 0]); // second row
  });

  it('draws each logo once, in the middle of its cell', () => {
    const { context, places } = recorder();
    const canvas = {
      width: 0,
      height: 0,
      getContext: () => context,
    } as unknown as HTMLCanvasElement;
    createLogoAtlas(names, { createCanvas: () => canvas, makePath });
    const middles = places.filter(([x, y]) => x >= CELL / 2 && y >= CELL / 2);
    expect(middles).toEqual([
      [64, 64],
      [192, 64],
      [320, 64],
      [448, 64],
      [64, 192],
    ]);
  });

  it('is a colour picture, and copes where nothing can be drawn', () => {
    const canvas = { width: 0, height: 0, getContext: () => null } as unknown as HTMLCanvasElement;
    const atlas = createLogoAtlas(['React'], { createCanvas: () => canvas, makePath });
    expect(atlas.texture.colorSpace).toBe(SRGBColorSpace);
  });
});
