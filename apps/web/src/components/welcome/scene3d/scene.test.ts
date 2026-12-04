import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { FontLoader } from 'three/addons/loaders/FontLoader.js';
import type * as Three from 'three';

/** The calls the stand-in renderer records, one spy per method the scene uses. */
type RendererSpies = Record<
  | 'setClearColor'
  | 'setPixelRatio'
  | 'setSize'
  | 'setAnimationLoop'
  | 'render'
  | 'dispose'
  | 'forceContextLoss',
  ReturnType<typeof vi.fn>
>;

// jsdom cannot make a WebGL context, so the renderer is a stand-in that records what it is asked.
const renderers = vi.hoisted(() => [] as Array<RendererSpies>);
vi.mock('three', async (importOriginal) => {
  const three = await importOriginal<typeof Three>();
  class FakeRenderer {
    domElement: HTMLCanvasElement;
    setClearColor = vi.fn();
    setPixelRatio = vi.fn();
    setSize = vi.fn();
    setAnimationLoop = vi.fn();
    render = vi.fn();
    dispose = vi.fn();
    forceContextLoss = vi.fn();
    constructor(options: { canvas: HTMLCanvasElement }) {
      this.domElement = options.canvas;
      renderers.push(this as unknown as RendererSpies);
    }
  }
  return { ...three, WebGLRenderer: FakeRenderer };
});

// The font is a network download and the reflection map needs a real GPU: both are stand-ins here.
const loaders = vi.hoisted(() => ({
  loadNameFont: vi.fn(),
  environmentDispose: vi.fn(),
  createEnvironment: vi.fn(),
}));
vi.mock('./font', () => ({ loadNameFont: loaders.loadNameFont }));
vi.mock('./environment', () => ({ createUnderwaterEnvironment: loaders.createEnvironment }));

// Bloom has its own tests; here only what the scene asks of it matters.
const glow = vi.hoisted(() => ({
  made: [] as Array<Record<'render' | 'resize' | 'dispose', ReturnType<typeof vi.fn>>>,
}));
vi.mock('./bloom', async (importOriginal) => ({
  ...(await importOriginal<object>()),
  createBloom: () => {
    const bloom = { render: vi.fn(), resize: vi.fn(), dispose: vi.fn() };
    glow.made.push(bloom);
    return bloom;
  },
}));

import { createScene, MAX_DELTA, MAX_PIXEL_RATIO, pixelRatioFor } from './scene';

const observers: Array<{ callback: () => void; disconnect: ReturnType<typeof vi.fn> }> = [];

function setHidden(hidden: boolean) {
  Object.defineProperty(document, 'hidden', { configurable: true, get: () => hidden });
  document.dispatchEvent(new Event('visibilitychange'));
}

function makeCanvas(width = 800, height = 400) {
  const canvas = document.createElement('canvas');
  Object.defineProperty(canvas, 'clientWidth', { configurable: true, value: width });
  Object.defineProperty(canvas, 'clientHeight', { configurable: true, value: height });
  return canvas;
}

/** The function the scene gave the renderer as its animation loop. */
const loopOf = (renderer: RendererSpies) =>
  renderer.setAnimationLoop.mock.calls.find(([fn]) => typeof fn === 'function')![0] as (
    time: number,
  ) => void;

describe('pixelRatioFor', () => {
  it('uses the device ratio, but never above the cap', () => {
    expect(pixelRatioFor(1)).toBe(1);
    expect(pixelRatioFor(1.5)).toBe(1.5);
    expect(pixelRatioFor(3)).toBe(MAX_PIXEL_RATIO);
  });

  it('never goes below 1, even for a missing or zero ratio', () => {
    expect(pixelRatioFor(0)).toBe(1);
    expect(pixelRatioFor(Number.NaN)).toBe(1);
  });
});

describe('createScene', () => {
  beforeEach(() => {
    renderers.length = 0;
    observers.length = 0;
    Object.defineProperty(document, 'hidden', { configurable: true, get: () => false });
    vi.stubGlobal(
      'ResizeObserver',
      class {
        disconnect = vi.fn();
        constructor(callback: () => void) {
          observers.push({ callback, disconnect: this.disconnect });
        }
        observe() {}
        unobserve() {}
      },
    );
  });
  afterEach(() => vi.unstubAllGlobals());

  it('makes a transparent renderer on the given canvas and sizes it to the canvas', () => {
    const canvas = makeCanvas(800, 400);
    const handle = createScene(canvas);
    const renderer = renderers[0]!;
    expect(handle.renderer.domElement).toBe(canvas);
    expect(renderer.setClearColor).toHaveBeenCalledWith(0x000000, 0);
    // `false`: the canvas's own CSS size is left alone.
    expect(renderer.setSize).toHaveBeenCalledWith(800, 400, false);
    expect(handle.camera.aspect).toBe(2);
    handle.dispose();
  });

  it('keeps the canvas and camera in step when the canvas is resized', () => {
    const canvas = makeCanvas(800, 400);
    const handle = createScene(canvas);
    Object.defineProperty(canvas, 'clientWidth', { configurable: true, value: 300 });
    Object.defineProperty(canvas, 'clientHeight', { configurable: true, value: 600 });
    observers[0]!.callback();
    expect(renderers[0]!.setSize).toHaveBeenLastCalledWith(300, 600, false);
    expect(handle.camera.aspect).toBe(0.5);
    handle.dispose();
  });

  it('tells resize subscribers the current size straight away, and again on every change', () => {
    const canvas = makeCanvas(800, 400);
    const handle = createScene(canvas);
    const sizes: Array<{ width: number; height: number; aspect: number }> = [];
    const stop = handle.onResize((size) => sizes.push(size));
    expect(sizes).toEqual([expect.objectContaining({ width: 800, height: 400, aspect: 2 })]);

    Object.defineProperty(canvas, 'clientWidth', { configurable: true, value: 300 });
    Object.defineProperty(canvas, 'clientHeight', { configurable: true, value: 600 });
    observers[0]!.callback();
    expect(sizes.at(-1)).toEqual(expect.objectContaining({ width: 300, height: 600, aspect: 0.5 }));

    stop();
    const count = sizes.length;
    observers[0]!.callback();
    expect(sizes).toHaveLength(count);
    handle.dispose();
  });

  it('adds the ocean with its fog, sized for the screen and animated every frame', () => {
    const handle = createScene(makeCanvas(1200, 700));
    const ocean = handle.scene.getObjectByName('ocean')!;
    expect(ocean).toBeDefined();
    expect(handle.scene.fog).not.toBeNull();
    // Desktop-sized canvas: the full cloud of plankton.
    const plankton = ocean.getObjectByName('plankton') as Three.Points;
    expect(plankton.geometry.getAttribute('position').count).toBe(300);

    const backdrop = ocean.getObjectByName('backdrop') as Three.Mesh;
    const clock = (backdrop.material as Three.ShaderMaterial).uniforms.uTime!;
    const loop = loopOf(renderers[0]!);
    loop(1000);
    loop(1100);
    expect(clock.value).toBeCloseTo(0.1, 5);
    handle.dispose();
  });

  it('uses fewer plankton on a tablet-sized canvas', () => {
    const handle = createScene(makeCanvas(800, 1000));
    const plankton = handle.scene.getObjectByName('plankton') as Three.Points;
    expect(plankton.geometry.getAttribute('position').count).toBe(150);
    handle.dispose();
  });

  it('frees the ocean too on dispose', () => {
    const handle = createScene(makeCanvas());
    const plankton = handle.scene.getObjectByName('plankton') as Three.Points;
    const backdrop = handle.scene.getObjectByName('backdrop') as Three.Mesh;
    const plankGeometry = vi.spyOn(plankton.geometry, 'dispose');
    const backdropMaterial = vi.spyOn(backdrop.material as Three.Material, 'dispose');
    handle.dispose();
    expect(plankGeometry).toHaveBeenCalled();
    expect(backdropMaterial).toHaveBeenCalled();
  });

  it('puts the sea creatures out from the start, fewer on a tablet, and frees them', () => {
    const desktop = createScene(makeCanvas(1200, 700));
    const creatures = desktop.scene.getObjectByName('creatures')!;
    expect(creatures.children).toHaveLength(4);
    const shoal = creatures.getObjectByName('shoal') as Three.InstancedMesh;
    const clock = (shoal.material as Three.ShaderMaterial).uniforms.uTime!;
    const loop = loopOf(renderers[0]!);
    loop(1000);
    loop(1100);
    expect(clock.value).toBeCloseTo(0.1, 5);
    const geometry = vi.spyOn(shoal.geometry, 'dispose');
    const buffers = vi.spyOn(shoal, 'dispose');
    desktop.dispose();
    expect(geometry).toHaveBeenCalled();
    expect(buffers).toHaveBeenCalled();

    const tablet = createScene(makeCanvas(800, 1000));
    expect(tablet.scene.getObjectByName('creatures')!.children).toHaveLength(3);
    tablet.dispose();
  });

  it('survives a canvas that has no size yet', () => {
    const handle = createScene(makeCanvas(0, 0));
    expect(Number.isFinite(handle.camera.aspect)).toBe(true);
    handle.dispose();
  });

  it('starts drawing straight away, and counts the frames', () => {
    const handle = createScene(makeCanvas());
    const loop = loopOf(renderers[0]!);
    expect(handle.frames).toBe(0);
    loop(1000);
    loop(1016);
    expect(handle.frames).toBe(2);
    expect(renderers[0]!.render).toHaveBeenCalledTimes(2);
    handle.dispose();
  });

  it('tells subscribers how long each step is: zero first, then capped', () => {
    const handle = createScene(makeCanvas());
    const loop = loopOf(renderers[0]!);
    const deltas: number[] = [];
    const stop = handle.onFrame((delta) => deltas.push(delta));
    loop(1000);
    loop(1016);
    loop(9000); // a long stall must not become one huge jump
    expect(deltas[0]).toBe(0);
    expect(deltas[1]).toBeCloseTo(0.016, 5);
    expect(deltas[2]).toBe(MAX_DELTA);
    stop();
    loop(9016);
    expect(deltas).toHaveLength(3);
    handle.dispose();
  });

  it('stops while the tab is hidden and resumes, with a zero first step, when it is back', () => {
    const handle = createScene(makeCanvas());
    const renderer = renderers[0]!;
    const deltas: number[] = [];
    handle.onFrame((delta) => deltas.push(delta));
    loopOf(renderer)(1000);

    setHidden(true);
    expect(renderer.setAnimationLoop).toHaveBeenLastCalledWith(null);

    setHidden(false);
    const resumed = renderer.setAnimationLoop.mock.calls.at(-1)![0] as (time: number) => void;
    expect(typeof resumed).toBe('function');
    resumed(60_000);
    expect(deltas.at(-1)).toBe(0);
    handle.dispose();
  });

  it('adds a turning box only when asked, so the empty scene is visibly alive', () => {
    const plain = createScene(makeCanvas());
    expect(plain.scene.getObjectByName('debug-box')).toBeUndefined();
    plain.dispose();

    const debug = createScene(makeCanvas(), { debug: true });
    const box = debug.scene.getObjectByName('debug-box')!;
    expect(box).toBeDefined();
    const before = box.rotation.y;
    loopOf(renderers[1]!)(1000);
    loopOf(renderers[1]!)(1100);
    expect(box.rotation.y).toBeGreaterThan(before);
    debug.dispose();
  });

  it('gives everything back on dispose, and only once', () => {
    const handle = createScene(makeCanvas(), { debug: true });
    const renderer = renderers[0]!;
    const box = handle.scene.getObjectByName('debug-box') as Three.Mesh;
    const geometry = vi.spyOn(box.geometry, 'dispose');
    const material = vi.spyOn(box.material as Three.Material, 'dispose');

    handle.dispose();
    expect(renderer.setAnimationLoop).toHaveBeenLastCalledWith(null);
    expect(renderer.dispose).toHaveBeenCalledTimes(1);
    expect(renderer.forceContextLoss).toHaveBeenCalledTimes(1);
    expect(geometry).toHaveBeenCalled();
    expect(material).toHaveBeenCalled();
    expect(observers[0]!.disconnect).toHaveBeenCalled();

    handle.dispose();
    expect(renderer.dispose).toHaveBeenCalledTimes(1);
  });

  it('does not wake up again after dispose when the tab comes back', () => {
    const handle = createScene(makeCanvas());
    const renderer = renderers[0]!;
    handle.dispose();
    const calls = renderer.setAnimationLoop.mock.calls.length;
    setHidden(true);
    setHidden(false);
    expect(renderer.setAnimationLoop.mock.calls).toHaveLength(calls);
  });
});

describe('createScene: the glass letters', () => {
  const font = new FontLoader().parse(
    JSON.parse(
      readFileSync(
        join(__dirname, '../../../../public/fonts/anton-tall-letters.typeface.json'),
        'utf8',
      ),
    ),
  );
  const texture = { isTexture: true } as unknown as Three.Texture;

  beforeEach(() => {
    renderers.length = 0;
    observers.length = 0;
    loaders.loadNameFont.mockReset().mockResolvedValue(font);
    loaders.environmentDispose.mockReset();
    loaders.createEnvironment
      .mockReset()
      .mockImplementation(() => ({ texture, dispose: loaders.environmentDispose }));
    Object.defineProperty(document, 'hidden', { configurable: true, get: () => false });
    vi.stubGlobal(
      'ResizeObserver',
      class {
        disconnect = vi.fn();
        constructor(callback: () => void) {
          observers.push({ callback, disconnect: this.disconnect });
        }
        observe() {}
        unobserve() {}
      },
    );
  });
  afterEach(() => vi.unstubAllGlobals());

  it('asks for no font, and draws no letters, when it is not given a name', () => {
    const handle = createScene(makeCanvas());
    expect(loaders.loadNameFont).not.toHaveBeenCalled();
    expect(handle.scene.getObjectByName('tanks')).toBeUndefined();
    handle.dispose();
  });

  it('adds the letters once the font arrives, with the reflection map, and says so', async () => {
    const onNameReady = vi.fn();
    const handle = createScene(makeCanvas(1200, 700), {
      lines: ['Ada', 'Lovelace'],
      onNameReady,
    });
    // The font is a separate download: the scene is already drawing without the letters.
    expect(handle.scene.getObjectByName('tanks')).toBeUndefined();
    expect(onNameReady).not.toHaveBeenCalled();

    await vi.waitFor(() => expect(onNameReady).toHaveBeenCalledTimes(1));
    const tanks = handle.scene.getObjectByName('tanks')!;
    expect(tanks.children.filter((child) => child.name.startsWith('tank-'))).toHaveLength(
      'AdaLovelace'.length,
    );
    expect(handle.scene.environment).toBe(texture);
    handle.dispose();
  });

  it('chooses the glass from the screen width: real glass on desktop, plain on tablet', async () => {
    const material = async (width: number) => {
      const onNameReady = vi.fn();
      const handle = createScene(makeCanvas(width, 700), { lines: ['Ada'], onNameReady });
      await vi.waitFor(() => expect(onNameReady).toHaveBeenCalled());
      const mesh = handle.scene.getObjectByName('tank-0-0-A') as Three.Mesh;
      const transmission = (mesh.material as Three.MeshPhysicalMaterial).transmission;
      handle.dispose();
      return transmission;
    };
    expect(await material(1440)).toBe(1);
    expect(await material(800)).toBe(0);
  });

  it('fits the letters to the box the page says the name is in, and again on resize', async () => {
    const canvas = makeCanvas(1000, 500);
    const box = { left: 100, top: 150, width: 800, height: 300 };
    const nameBox = vi.fn(() => ({ ...box }));
    const onNameReady = vi.fn();
    const handle = createScene(canvas, { lines: ['Ada', 'Lovelace'], nameBox, onNameReady });
    await vi.waitFor(() => expect(onNameReady).toHaveBeenCalled());
    const tanks = handle.scene.getObjectByName('tanks')!;
    const first = tanks.scale.x;
    expect(nameBox).toHaveBeenCalled();
    // The box is centred horizontally, and its middle is 50px below the canvas middle.
    expect(tanks.position.x).toBeCloseTo(0, 5);
    expect(tanks.position.y).toBeLessThan(0);

    // The page gets narrower: the box shrinks, and the letters with it.
    Object.defineProperty(canvas, 'clientWidth', { configurable: true, value: 500 });
    box.left = 50;
    box.width = 400;
    observers[0]!.callback();
    expect(tanks.scale.x).toBeLessThan(first);
    handle.dispose();
  });

  it('falls back to the middle of the screen when the page cannot say where the name is', async () => {
    const onNameReady = vi.fn();
    const handle = createScene(makeCanvas(), {
      lines: ['Ada'],
      nameBox: () => null,
      onNameReady,
    });
    await vi.waitFor(() => expect(onNameReady).toHaveBeenCalled());
    const tanks = handle.scene.getObjectByName('tanks')!;
    expect(tanks.position.x).toBe(0);
    expect(tanks.position.y).toBe(0);
    expect(tanks.scale.x).toBeGreaterThan(0);
    handle.dispose();
  });

  it('fades the letters in as the scene runs', async () => {
    const onNameReady = vi.fn();
    const handle = createScene(makeCanvas(1200, 700), { lines: ['Ada'], onNameReady });
    await vi.waitFor(() => expect(onNameReady).toHaveBeenCalled());
    const mesh = handle.scene.getObjectByName('tank-0-0-A') as Three.Mesh;
    const glass = mesh.material as Three.MeshPhysicalMaterial;
    const loop = loopOf(renderers[0]!);
    loop(1000);
    expect(glass.opacity).toBe(0);
    loop(1100); // 0.1s later; the whole reveal takes under a second
    loop(1200);
    loop(1300);
    expect(glass.opacity).toBeGreaterThan(0);
    handle.dispose();
  });

  it('keeps going, with a warning, if the font cannot be loaded', async () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    loaders.loadNameFont.mockRejectedValue(new Error('404'));
    const onNameReady = vi.fn();
    const handle = createScene(makeCanvas(), { lines: ['Ada'], onNameReady });
    await vi.waitFor(() => expect(warn).toHaveBeenCalled());
    expect(onNameReady).not.toHaveBeenCalled();
    expect(handle.scene.getObjectByName('tanks')).toBeUndefined();
    expect(handle.scene.getObjectByName('ocean')).toBeDefined(); // the ocean is unaffected
    handle.dispose();
    warn.mockRestore();
  });

  it('adds nothing if it was disposed while the font was still downloading', async () => {
    let arrive!: (value: typeof font) => void;
    loaders.loadNameFont.mockReturnValue(new Promise((resolve) => (arrive = resolve)));
    const onNameReady = vi.fn();
    const handle = createScene(makeCanvas(), { lines: ['Ada'], onNameReady });
    handle.dispose();
    arrive(font);
    await new Promise((resolve) => setTimeout(resolve, 10));
    expect(onNameReady).not.toHaveBeenCalled();
    expect(loaders.createEnvironment).not.toHaveBeenCalled();
    expect(handle.scene.getObjectByName('tanks')).toBeUndefined();
  });

  it('frees the letters and the reflection map on dispose', async () => {
    const onNameReady = vi.fn();
    const handle = createScene(makeCanvas(), { lines: ['Ada'], onNameReady });
    await vi.waitFor(() => expect(onNameReady).toHaveBeenCalled());
    const mesh = handle.scene.getObjectByName('tank-0-0-A') as Three.Mesh;
    const geometry = vi.spyOn(mesh.geometry, 'dispose');
    const material = vi.spyOn(mesh.material as Three.Material, 'dispose');
    handle.dispose();
    expect(geometry).toHaveBeenCalled();
    expect(material).toHaveBeenCalled();
    expect(loaders.environmentDispose).toHaveBeenCalledTimes(1);
    expect(handle.scene.environment).toBeNull();
  });

  describe('bloom and the quality guard', () => {
    const ready = async (width: number) => {
      glow.made.length = 0;
      const canvas = makeCanvas(width, 800);
      const onNameReady = vi.fn();
      const handle = createScene(canvas, { lines: ['Ada'], onNameReady });
      await vi.waitFor(() => expect(onNameReady).toHaveBeenCalled());
      const renderer = renderers.at(-1)!;
      const loop = loopOf(renderer);
      let time = 1000;
      /** Runs the loop for `seconds` at `fps`. */
      const run = (seconds: number, fps: number) => {
        for (let i = 0; i < seconds * fps; i += 1) loop((time += 1000 / fps));
      };
      const glass = () =>
        (handle.scene.getObjectByName('tank-0-0-A') as Three.Mesh)
          .material as Three.MeshPhysicalMaterial;
      return { canvas, handle, renderer, run, glass };
    };
    afterEach(() => vi.restoreAllMocks());

    it('blooms after each frame on desktop, and not at all on a tablet', async () => {
      const desktop = await ready(1440);
      expect(glow.made).toHaveLength(1);
      desktop.run(1, 60);
      expect(glow.made[0]!.render).toHaveBeenCalledTimes(60);
      expect(glow.made[0]!.resize).toHaveBeenCalled();
      desktop.handle.dispose();
      expect(glow.made[0]!.dispose).toHaveBeenCalled();

      const tablet = await ready(800);
      expect(glow.made).toHaveLength(0);
      tablet.handle.dispose();
    });

    it('keeps everything on a machine that keeps up', async () => {
      const made = await ready(1440);
      made.run(40, 60);
      expect(made.canvas.dataset.quality).toBe('full');
      expect(glow.made[0]!.dispose).not.toHaveBeenCalled();
      made.handle.dispose();
    });

    it('on a slow desktop drops bloom, then sharpness, then the refracting glass', async () => {
      vi.spyOn(window, 'devicePixelRatio', 'get').mockReturnValue(2);
      const made = await ready(1440);
      const seen: string[] = [];
      for (let i = 0; i < 30; i += 1) {
        made.run(1, 20);
        const now = made.canvas.dataset.quality!;
        if (seen.at(-1) !== now) seen.push(now);
      }
      expect(seen).toEqual(['full', 'no-bloom', 'low-res', 'plain-glass']);
      expect(glow.made[0]!.dispose).toHaveBeenCalledTimes(1);
      expect(made.renderer.setPixelRatio).toHaveBeenLastCalledWith(1);
      expect(made.glass().transmission).toBe(0);
      // Bloom is gone for good: no more drawing of it, even after a resize.
      const drawn = glow.made[0]!.render.mock.calls.length;
      observers.at(-1)!.callback();
      made.run(1, 20);
      expect(glow.made[0]!.render).toHaveBeenCalledTimes(drawn);
      expect(made.renderer.setPixelRatio).toHaveBeenLastCalledWith(1);
      made.handle.dispose();
    });

    it('on an ordinary screen has no sharpness to give up', async () => {
      vi.spyOn(window, 'devicePixelRatio', 'get').mockReturnValue(1);
      const made = await ready(1440);
      made.run(10, 20);
      expect(made.canvas.dataset.quality).toBe('no-bloom');
      made.run(10, 20);
      expect(made.canvas.dataset.quality).toBe('plain-glass');
      made.handle.dispose();
    });

    it('on a slow tablet only gives up sharpness', async () => {
      vi.spyOn(window, 'devicePixelRatio', 'get').mockReturnValue(2);
      const made = await ready(800);
      made.run(30, 20);
      expect(made.canvas.dataset.quality).toBe('low-res');
      made.handle.dispose();
    });
  });

  describe('losing the graphics', () => {
    it('stops drawing and says so', () => {
      const canvas = makeCanvas();
      const onContextLost = vi.fn();
      const handle = createScene(canvas, { onContextLost });
      canvas.dispatchEvent(new Event('webglcontextlost'));
      expect(onContextLost).toHaveBeenCalledTimes(1);
      expect(renderers.at(-1)!.setAnimationLoop).toHaveBeenLastCalledWith(null);
      handle.dispose();
      // There is nothing left to let go of.
      expect(renderers.at(-1)!.forceContextLoss).not.toHaveBeenCalled();
    });

    it('does not mistake its own tidying up for that', () => {
      const canvas = makeCanvas();
      const onContextLost = vi.fn();
      createScene(canvas, { onContextLost }).dispose();
      canvas.dispatchEvent(new Event('webglcontextlost'));
      expect(onContextLost).not.toHaveBeenCalled();
    });
  });

  describe('the fish', () => {
    const kinds = [
      { name: 'Python', type: 'hero', count: 1, size: 1.6, colour: 'yellow' },
      { name: 'SQL', type: 'school', count: 5, size: 1, colour: 'pink' },
    ] as const;

    it('puts the fish in the tanks once the letters are there, and says so', async () => {
      const onFishReady = vi.fn();
      const onNameReady = vi.fn();
      const handle = createScene(makeCanvas(1400, 800), {
        lines: ['Oluwasemilore', 'Odusola'],
        fish: [...kinds],
        onFishReady,
        onNameReady,
      });
      await vi.waitFor(() => expect(onFishReady).toHaveBeenCalledTimes(1));
      expect(onNameReady).toHaveBeenCalledTimes(1);
      const fish = handle.scene.getObjectByName('tanks')!.getObjectByName('fish')!;
      const counts = fish.children.map((mesh) => (mesh as Three.InstancedMesh).count);
      expect(counts.reduce((a, b) => a + b, 0)).toBe(6);
      handle.dispose();
    });

    it('animates the fish every frame, after the tanks', async () => {
      const onFishReady = vi.fn();
      const handle = createScene(makeCanvas(1400, 800), {
        lines: ['Oluwasemilore'],
        fish: [...kinds],
        onFishReady,
      });
      await vi.waitFor(() => expect(onFishReady).toHaveBeenCalled());
      const school = handle.scene
        .getObjectByName('tanks')!
        .getObjectByName('swimmers') as Three.InstancedMesh;
      const loop = loopOf(renderers[0]!);
      loop(1000);
      const before = school.instanceMatrix.version;
      loop(1100);
      expect(school.instanceMatrix.version).toBeGreaterThan(before);
      handle.dispose();
    });

    it('uses fewer fish on a tablet-sized canvas', async () => {
      const count = async (width: number) => {
        const onFishReady = vi.fn();
        const handle = createScene(makeCanvas(width, 700), {
          lines: ['Oluwasemilore', 'Odusola'],
          fish: [...kinds],
          onFishReady,
        });
        await vi.waitFor(() => expect(onFishReady).toHaveBeenCalled());
        const total = handle.scene
          .getObjectByName('fish')!
          .children.reduce((sum, mesh) => sum + (mesh as Three.InstancedMesh).count, 0);
        handle.dispose();
        return total;
      };
      expect(await count(800)).toBeLessThan(await count(1400));
    });

    it('lets the fish be touched when told where to listen, and stops on dispose', async () => {
      const target = document.createElement('div');
      const label = document.createElement('div');
      const listen = vi.spyOn(target, 'addEventListener');
      const stop = vi.spyOn(target, 'removeEventListener');
      const onFishReady = vi.fn();
      const handle = createScene(makeCanvas(1400, 800), {
        lines: ['Oluwasemilore'],
        fish: [...kinds],
        pointer: { target, label },
        onFishReady,
      });
      await vi.waitFor(() => expect(onFishReady).toHaveBeenCalled());
      expect(listen.mock.calls.map(([type]) => type)).toContain('pointerdown');
      const loop = loopOf(renderers[0]!);
      loop(1000);
      loop(1100);
      expect(label.hidden).toBe(true); // nobody is pointing
      handle.dispose();
      expect(stop.mock.calls.map(([type]) => type)).toContain('pointerdown');
    });

    it('adds no fish, and does not say so, when it is given none', async () => {
      const onFishReady = vi.fn();
      const onNameReady = vi.fn();
      const handle = createScene(makeCanvas(), {
        lines: ['Ada'],
        fish: [],
        onFishReady,
        onNameReady,
      });
      await vi.waitFor(() => expect(onNameReady).toHaveBeenCalled());
      expect(onFishReady).not.toHaveBeenCalled();
      expect(handle.scene.getObjectByName('fish')).toBeUndefined();
      handle.dispose();
    });

    it('adds no fish when none of them finds room, and frees what it made', async () => {
      const onNameReady = vi.fn();
      const onFishReady = vi.fn();
      const handle = createScene(makeCanvas(), {
        lines: ['Ada'],
        fish: [{ ...kinds[1], size: 80 }],
        onNameReady,
        onFishReady,
      });
      await vi.waitFor(() => expect(onNameReady).toHaveBeenCalled());
      expect(onFishReady).not.toHaveBeenCalled();
      expect(handle.scene.getObjectByName('fish')).toBeUndefined();
      handle.dispose();
    });

    it('frees the fish on dispose, including their instance buffers', async () => {
      const onFishReady = vi.fn();
      const handle = createScene(makeCanvas(1400, 800), {
        lines: ['Oluwasemilore'],
        fish: [...kinds],
        onFishReady,
      });
      await vi.waitFor(() => expect(onFishReady).toHaveBeenCalled());
      const school = handle.scene
        .getObjectByName('tanks')!
        .getObjectByName('swimmers') as Three.InstancedMesh;
      const geometry = vi.spyOn(school.geometry, 'dispose');
      const material = vi.spyOn(school.material as Three.Material, 'dispose');
      const mesh = vi.spyOn(school, 'dispose');
      handle.dispose();
      expect(geometry).toHaveBeenCalled();
      expect(material).toHaveBeenCalled();
      expect(mesh).toHaveBeenCalled();
    });
  });

  describe('the purifier', () => {
    it('puts the purifier under the letters, with a collar on every letter, and no sooner', async () => {
      const onNameReady = vi.fn();
      const handle = createScene(makeCanvas(1400, 800), {
        lines: ['Oluwasemilore'],
        onNameReady,
      });
      expect(handle.scene.getObjectByName('purifier')).toBeUndefined();
      await vi.waitFor(() => expect(onNameReady).toHaveBeenCalled());
      const tanks = handle.scene.getObjectByName('tanks')!;
      expect(tanks.getObjectByName('purifier')).toBeDefined();
      const collars: Three.Object3D[] = [];
      tanks.traverse((o) => o.name === 'collar' && collars.push(o));
      expect(collars).toHaveLength('Oluwasemilore'.length);
      handle.dispose();
    });

    it('starts the pipes flowing as frames are drawn', async () => {
      const onNameReady = vi.fn();
      const handle = createScene(makeCanvas(1400, 800), {
        lines: ['Oluwasemilore'],
        onNameReady,
      });
      await vi.waitFor(() => expect(onNameReady).toHaveBeenCalled());
      const clean = handle.scene.getObjectByName('clean-water') as Three.Points;
      const alpha = clean.geometry.getAttribute('aAlpha') as Three.BufferAttribute;
      const loop = loopOf(renderers[0]!);
      loop(1000);
      loop(1100);
      loop(1200);
      expect(Array.from(alpha.array).some((a) => a > 0)).toBe(true);
      handle.dispose();
    });

    it('frees the purifier on dispose', async () => {
      const onNameReady = vi.fn();
      const handle = createScene(makeCanvas(1400, 800), {
        lines: ['Oluwasemilore'],
        onNameReady,
      });
      await vi.waitFor(() => expect(onNameReady).toHaveBeenCalled());
      const clean = handle.scene.getObjectByName('clean-water') as Three.Points;
      const geometry = vi.spyOn(clean.geometry, 'dispose');
      const material = vi.spyOn(clean.material as Three.Material, 'dispose');
      handle.dispose();
      expect(geometry).toHaveBeenCalled();
      expect(material).toHaveBeenCalled();
    });
  });
});
