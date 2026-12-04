import { describe, expect, it } from 'vitest';
import { PerspectiveCamera, ShaderMaterial, type Mesh, type Points } from 'three';
import {
  BEAMS,
  DEFAULT_WATER,
  createOcean,
  planktonCountFor,
  readWaterColours,
  seededRandom,
  visibleSize,
} from './ocean';

function makeCamera() {
  const camera = new PerspectiveCamera(45, 2, 0.1, 400);
  camera.position.set(0, 0, 30);
  return camera;
}

const RESIZE = { width: 1000, height: 500, aspect: 2, pixelRatio: 2 };

describe('visibleSize', () => {
  it('is the part of a plane the camera sees, wider for a wider screen and for farther planes', () => {
    const camera = makeCamera();
    const near = visibleSize(camera, 2, 0);
    // 45 degrees of view at distance 30: 2 * tan(22.5 degrees) * 30.
    expect(near.height).toBeCloseTo(24.853, 2);
    expect(near.width).toBeCloseTo(near.height * 2, 5);
    expect(visibleSize(camera, 2, -20).height).toBeGreaterThan(near.height);
  });
});

describe('planktonCountFor', () => {
  it('uses fewer specks on tablets than on desktops', () => {
    expect(planktonCountFor(1440)).toBe(300);
    expect(planktonCountFor(1024)).toBe(300);
    expect(planktonCountFor(800)).toBe(150);
  });
});

describe('seededRandom', () => {
  it('gives the same numbers for the same seed, always inside 0..1', () => {
    const a = seededRandom(7);
    const b = seededRandom(7);
    const first = Array.from({ length: 50 }, () => a());
    expect(first).toEqual(Array.from({ length: 50 }, () => b()));
    expect(first.every((n) => n >= 0 && n < 1)).toBe(true);
    expect(seededRandom(8)()).not.toBe(first[0]);
  });
});

describe('readWaterColours', () => {
  it('reads the --water-* tokens from the page', () => {
    const element = document.createElement('div');
    element.style.setProperty('--water-top', '#112233');
    element.style.setProperty('--water-bottom', ' #445566 ');
    element.style.setProperty('--water-glow', '#778899');
    document.body.append(element);
    expect(readWaterColours(element)).toEqual({
      top: '#112233',
      bottom: '#445566',
      glow: '#778899',
    });
    element.remove();
  });

  it('falls back to the defaults when a token is missing or is not a #rrggbb colour', () => {
    const element = document.createElement('div');
    element.style.setProperty('--water-top', 'rebeccapurple');
    document.body.append(element);
    expect(readWaterColours(element)).toEqual(DEFAULT_WATER);
    element.remove();
  });
});

describe('createOcean', () => {
  it('has a backdrop, one mesh per beam and a plankton cloud of the requested size', () => {
    const ocean = createOcean({ camera: makeCamera(), planktonCount: 120 });
    const backdrop = ocean.group.getObjectByName('backdrop') as Mesh;
    const plankton = ocean.group.getObjectByName('plankton') as Points;
    expect(backdrop).toBeDefined();
    expect(plankton.geometry.getAttribute('position').count).toBe(120);
    expect(plankton.geometry.getAttribute('aSeed').count).toBe(120);

    const shaders = new Set<ShaderMaterial>();
    ocean.group.traverse((object) => {
      const material = (object as Mesh).material;
      if (material instanceof ShaderMaterial) shaders.add(material);
    });
    // backdrop + beams + plankton
    expect(shaders.size).toBe(BEAMS.length + 2);
  });

  it('puts the backdrop behind everything and keeps the transparent effects out of the depth buffer', () => {
    const ocean = createOcean({ camera: makeCamera() });
    const backdrop = ocean.group.getObjectByName('backdrop') as Mesh;
    const material = backdrop.material as ShaderMaterial;
    expect(backdrop.renderOrder).toBeLessThan(0);
    expect(material.depthTest).toBe(false);
    expect(material.depthWrite).toBe(false);

    const plankton = (ocean.group.getObjectByName('plankton') as Points).material as ShaderMaterial;
    expect(plankton.transparent).toBe(true);
    expect(plankton.depthWrite).toBe(false);
  });

  it('hands the backdrop to three as linear light, so the glass sees the right ocean', () => {
    const ocean = createOcean({ camera: makeCamera() });
    const material = (ocean.group.getObjectByName('backdrop') as Mesh).material as ShaderMaterial;
    // Written raw, the sRGB numbers went into the glass's (linear) hidden picture and came out
    // washed out and too bright.
    expect(material.fragmentShader).toContain('srgbToLinear');
    expect(material.fragmentShader).toContain('colorspace_fragment');
  });

  it('gives the backdrop the page colours, as sRGB values', () => {
    const ocean = createOcean({
      camera: makeCamera(),
      colours: { top: '#ff0000', bottom: '#00ff00', glow: '#0000ff' },
    });
    const uniforms = ((ocean.group.getObjectByName('backdrop') as Mesh).material as ShaderMaterial)
      .uniforms;
    expect(uniforms.uTop!.value.toArray()).toEqual([1, 0, 0]);
    expect(uniforms.uBottom!.value.toArray()).toEqual([0, 1, 0]);
    expect(uniforms.uGlow!.value.toArray()).toEqual([0, 0, 1]);
  });

  it('makes the same plankton every time', () => {
    const positions = () =>
      Array.from(
        (
          createOcean({ camera: makeCamera(), planktonCount: 10 }).group.getObjectByName(
            'plankton',
          ) as Points
        ).geometry.getAttribute('position').array,
      );
    expect(positions()).toEqual(positions());
  });

  it('keeps the plankton inside the unit cube the shader scales to the screen', () => {
    const plankton = createOcean({
      camera: makeCamera(),
      planktonCount: 300,
    }).group.getObjectByName('plankton') as Points;
    const values = Array.from(plankton.geometry.getAttribute('position').array);
    expect(values.every((v) => v >= -0.5 && v <= 0.5)).toBe(true);
  });

  it('feeds the clock to every shader on update, and sways the beams', () => {
    const ocean = createOcean({ camera: makeCamera() });
    ocean.resize(RESIZE);
    const pivots = ocean.group.children.filter((child) => child.type === 'Group');
    expect(pivots).toHaveLength(BEAMS.length);
    const before = pivots.map((pivot) => pivot.rotation.z);

    ocean.update(2.5);
    ocean.group.traverse((object) => {
      const material = (object as Mesh).material;
      if (material instanceof ShaderMaterial) expect(material.uniforms.uTime!.value).toBe(2.5);
    });
    expect(pivots.map((pivot) => pivot.rotation.z)).not.toEqual(before);
    // Gently: never further than 0.04 radians from the beam's own slant.
    pivots.forEach((pivot, index) => {
      expect(Math.abs(pivot.rotation.z - BEAMS[index]!.angle)).toBeLessThanOrEqual(0.04 + 1e-9);
    });
  });

  it('lays the beams across the screen on resize, hanging from just above the top edge', () => {
    const camera = makeCamera();
    const ocean = createOcean({ camera });
    ocean.resize(RESIZE);
    const plane = visibleSize(camera, RESIZE.aspect, -20);
    const pivots = ocean.group.children.filter((child) => child.type === 'Group');
    pivots.forEach((pivot, index) => {
      expect(pivot.position.x).toBeCloseTo(BEAMS[index]!.x * plane.width, 5);
      expect(pivot.position.y).toBeGreaterThan(plane.height / 2); // above the visible top
      const mesh = pivot.children[0]!;
      expect(mesh.scale.x).toBeCloseTo(BEAMS[index]!.width * plane.width, 5);
      expect(mesh.position.y).toBeCloseTo(-mesh.scale.y / 2, 5); // hangs down from the pivot
    });
  });

  it('keeps every beam fading out before the middle of the screen, so the text stays readable', () => {
    const camera = makeCamera();
    const ocean = createOcean({ camera });
    ocean.resize(RESIZE);
    const plane = visibleSize(camera, RESIZE.aspect, -20);
    const pivot = ocean.group.children.find((child) => child.type === 'Group')!;
    const end = pivot.position.y + pivot.children[0]!.position.y * 2; // the beam's far tip
    // Even with its slant ignored, the tip is no lower than 35% up from the bottom (65% down).
    expect(end).toBeGreaterThan(-plane.height * 0.15 - 1e-6);
  });

  it('scales the plankton volume and the sprite size with the screen', () => {
    const camera = makeCamera();
    const ocean = createOcean({ camera });
    ocean.resize(RESIZE);
    const material = (ocean.group.getObjectByName('plankton') as Points).material as ShaderMaterial;
    const screen = visibleSize(camera, RESIZE.aspect, 0);
    expect(material.uniforms.uVolume!.value.x).toBeCloseTo(screen.width * 1.1, 5);
    expect(material.uniforms.uVolume!.value.y).toBeCloseTo(screen.height * 1.1, 5);
    expect(material.uniforms.uPixelRatio!.value).toBe(2);
  });

  it('brings a fog in the water colour, which only far things feel', () => {
    const ocean = createOcean({ camera: makeCamera() });
    // At the camera's distance from the middle of the scene (30 units) the fog is faint (< 15%).
    const density = ocean.fog.density;
    expect(1 - Math.exp(-((density * 30) ** 2))).toBeLessThan(0.15);
    // Twice as far, it is clearly there.
    expect(1 - Math.exp(-((density * 60) ** 2))).toBeGreaterThan(0.3);
  });
});
