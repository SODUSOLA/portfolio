import {
  BoxGeometry,
  Mesh,
  MeshBasicMaterial,
  PerspectiveCamera,
  Scene,
  WebGLRenderer,
  type BufferGeometry,
  type InstancedMesh,
  type Material,
  type Object3D,
  type Texture,
} from 'three';
import {
  createOcean,
  planktonCountFor,
  readWaterColours,
  visibleSize,
  type ResizeInfo,
} from './ocean';
import { createBloom, type Bloom } from './bloom';
import { createCreatures } from './creatures';
import { createUnderwaterEnvironment, type UnderwaterEnvironment } from './environment';
import { loadNameFont } from './font';
import { createFish } from './fish';
import { createInteraction, type Interaction } from './interact';
import { createPurifier } from './purifier';
import { createQualityGuard, type QualityStep } from './quality';
import type { FishKind } from './fish-settings';
import { readTankColours } from './water';
import {
  boxToWorld,
  createTanks,
  fallbackBox,
  glassQualityFor,
  type PixelBox,
  type Tanks,
} from './tanks';

/**
 * The 3D welcome's foundation (Amendment 4, module 1): a renderer, a camera, a scene and a render
 * loop that behaves itself. Later modules add to `scene` and subscribe with `onFrame`; none of
 * them touch the plumbing here.
 *
 * What it takes care of:
 *  - the canvas always matches its on-screen size (`ResizeObserver`), at a capped pixel ratio so a
 *    high-density phone-sized GPU load never gets out of hand;
 *  - the loop stops while the tab is hidden, and a long pause never shows up as one huge jump;
 *  - on a machine that cannot keep up, the costlier niceties are given up one by one;
 *  - if the browser takes the graphics away, the loop stops and the caller is told;
 *  - `dispose()` hands every GPU resource back, so entering the site leaves nothing running.
 *
 * This file imports `three`, so it is only ever loaded through `import('./scene')` (see
 * Scene3D.tsx): the library is a separate download that only the welcome screen asks for.
 */

/**
 * Sharper than this costs a lot of GPU time for little visible gain: on a retina screen, going
 * from 1.5 to 2 means about 1.8x the pixels, and (measured on an integrated GPU) roughly half
 * the frame rate once the glass letters are on screen. The scene is soft water and glass; the
 * sharp text on the page is HTML and is not affected.
 */
export const MAX_PIXEL_RATIO = 1.5;
/** How big the picture behind the refracting glass is, compared with the screen. */
export const TRANSMISSION_SCALE = 0.35;
/** The longest step the animation ever takes, in seconds (e.g. after coming back to the tab). */
export const MAX_DELTA = 0.1;

/** Called every frame with the seconds since the last frame and the seconds since the start. */
export type FrameCallback = (delta: number, elapsed: number) => void;

/** Called whenever the canvas changes size. `width` and `height` are in CSS pixels. */
export type ResizeCallback = (size: ResizeInfo) => void;

export interface SceneHandle {
  readonly scene: Scene;
  readonly camera: PerspectiveCamera;
  readonly renderer: WebGLRenderer;
  /** How many frames have been drawn. */
  readonly frames: number;
  /** Run `callback` every frame. Returns a function that stops it. */
  onFrame(callback: FrameCallback): () => void;
  /** Run `callback` now with the current size, and again whenever it changes. Returns a stopper. */
  onResize(callback: ResizeCallback): () => void;
  /** Free everything. The handle is unusable afterwards. */
  dispose(): void;
}

export interface SceneOptions {
  /** Adds a slowly turning wireframe box, so the loop is visibly alive while the scene is empty. */
  debug?: boolean;
  /** The name as glass letters (module 3), one entry per line. Without it there are no letters. */
  lines?: string[];
  /** Where the HTML name is, in CSS pixels from the canvas's top-left; the letters fill that box. */
  nameBox?: () => PixelBox | null;
  /** Called once the glass letters are on screen. If the font cannot load, it is never called. */
  onNameReady?: () => void;
  /** The fish to put in the tanks (module 5): see `planFish`. Without it the tanks stay empty. */
  fish?: FishKind[];
  /** Called once the fish are in the tanks. Never called if no fish found a tank. */
  onFishReady?: () => void;
  /**
   * Lets the visitor touch the fish (module 11): `target` hears the pointer and `label` shows a
   * fish's name. Without it they only swim.
   */
  pointer?: { target: HTMLElement; label: HTMLElement };
  /** Called if the browser takes the graphics context away: nothing more can be drawn. */
  onContextLost?: () => void;
}

export const pixelRatioFor = (devicePixelRatio: number, cap = MAX_PIXEL_RATIO) =>
  Math.min(Math.max(devicePixelRatio || 1, 1), cap);

/** Free the GPU memory of everything below `root`. */
export function disposeTree(root: Object3D) {
  root.traverse((object) => {
    const item = object as Object3D & {
      geometry?: BufferGeometry;
      material?: Material | Material[];
    };
    item.geometry?.dispose();
    // An instanced mesh also holds its own matrix and colour buffers on the GPU.
    if ((object as Partial<InstancedMesh>).isInstancedMesh) (object as InstancedMesh).dispose();
    for (const material of [item.material ?? []].flat()) {
      // A material can hold textures (maps) that also live on the GPU.
      for (const value of Object.values(material)) {
        if (value && (value as Texture).isTexture) (value as Texture).dispose();
      }
      material.dispose();
    }
  });
}

/** Throws if the browser cannot make a WebGL context; the caller falls back to the 2D welcome. */
export function createScene(canvas: HTMLCanvasElement, options: SceneOptions = {}): SceneHandle {
  const renderer = new WebGLRenderer({
    canvas,
    antialias: true,
    // Transparent, so the page's own water colour shows until a module paints something there.
    alpha: true,
    powerPreference: 'high-performance',
  });
  renderer.setClearColor(0x000000, 0);

  const scene = new Scene();
  const camera = new PerspectiveCamera(45, 1, 0.1, 400);
  camera.position.set(0, 0, 30);

  const callbacks = new Set<FrameCallback>();
  const resizeCallbacks = new Set<ResizeCallback>();
  let size: ResizeInfo = { width: 1, height: 1, aspect: 1, pixelRatio: 1 };
  let frames = 0;
  let last: number | undefined;
  let elapsed = 0;
  let running = false;
  let disposed = false;
  /** The quality guard lowers this on a slow machine. */
  let ratioCap = MAX_PIXEL_RATIO;
  /** Desktop only (module 12), and the first thing to go on a slow machine. */
  let bloom: Bloom | undefined;

  function resize() {
    const width = Math.max(canvas.clientWidth, 1);
    const height = Math.max(canvas.clientHeight, 1);
    const pixelRatio = pixelRatioFor(window.devicePixelRatio, ratioCap);
    renderer.setPixelRatio(pixelRatio);
    // `false`: leave the canvas's CSS size alone (it fills its parent); only set the bitmap size.
    renderer.setSize(width, height, false);
    camera.aspect = width / height;
    camera.updateProjectionMatrix();
    size = { width, height, aspect: camera.aspect, pixelRatio };
    for (const callback of resizeCallbacks) callback(size);
  }

  function tick(time: number) {
    const delta = last === undefined ? 0 : Math.min((time - last) / 1000, MAX_DELTA);
    last = time;
    elapsed += delta;
    frames += 1;
    for (const callback of callbacks) callback(delta, elapsed);
    renderer.render(scene, camera);
    bloom?.render();
  }

  function start() {
    if (running || disposed) return;
    running = true;
    last = undefined; // so the first step after a pause is zero, not the whole pause
    renderer.setAnimationLoop(tick);
  }

  function stop() {
    if (!running) return;
    running = false;
    renderer.setAnimationLoop(null);
  }

  const onVisibility = () => (document.hidden ? stop() : start());
  document.addEventListener('visibilitychange', onVisibility);

  let lost = false;
  const onContextLost = () => {
    lost = true;
    stop();
    options.onContextLost?.();
  };
  canvas.addEventListener('webglcontextlost', onContextLost);

  const observer = new ResizeObserver(resize);
  observer.observe(canvas);
  resize();

  if (options.debug) {
    const box = new Mesh(
      new BoxGeometry(8, 8, 8),
      new MeshBasicMaterial({ color: 0x5ec8d8, wireframe: true }),
    );
    box.name = 'debug-box';
    scene.add(box);
    callbacks.add((delta) => {
      box.rotation.x += delta * 0.5;
      box.rotation.y += delta * 0.8;
    });
  }

  // The ocean (module 2): gradient water, fog, light beams and plankton.
  const ocean = createOcean({
    camera,
    colours: readWaterColours(canvas),
    planktonCount: planktonCountFor(size.width),
  });
  scene.add(ocean.group);
  scene.fog = ocean.fog;
  callbacks.add((_delta, elapsed) => ocean.update(elapsed));
  resizeCallbacks.add(ocean.resize);
  ocean.resize(size);

  // The whale, the rays and the distant shoal (module 9). Part of the water: no download needed.
  const creatures = createCreatures({
    camera,
    quality: glassQualityFor(size.width),
    colours: readWaterColours(canvas),
  });
  scene.add(creatures.group);
  callbacks.add((_delta, elapsed) => creatures.update(elapsed));
  resizeCallbacks.add(creatures.resize);
  creatures.resize(size);

  // The glass letters (module 3). The font is its own small download, so the letters arrive a
  // moment after the ocean; until then (and if the font fails) the page's HTML name stays visible.
  let environment: UnderwaterEnvironment | undefined;
  let interaction: Interaction | undefined;
  if (options.lines?.length) {
    const lines = options.lines;
    loadNameFont()
      .then((font) => {
        if (disposed) return;
        environment = createUnderwaterEnvironment(renderer, readWaterColours(canvas));
        scene.environment = environment.texture;
        const quality = glassQualityFor(size.width);
        // What the glass refracts is drawn into a hidden picture first. Refraction is blurry
        // anyway, so a smaller picture looks the same and costs far less on a retina screen.
        renderer.transmissionResolutionScale = TRANSMISSION_SCALE;
        const tanks: Tanks = createTanks({
          font,
          lines,
          quality,
          colours: readTankColours(canvas),
        });
        scene.add(tanks.group);
        callbacks.add((_delta, elapsed) => tanks.update(elapsed));
        // The letters fill the box where the HTML name sits, so the page layout stays in CSS.
        const fit = (info: ResizeInfo) => {
          const visible = visibleSize(camera, info.aspect, 0);
          const box = options.nameBox?.();
          tanks.layout(box ? boxToWorld(box, info, visible) : fallbackBox(visible));
        };
        resizeCallbacks.add(fit);
        fit(size);
        // The purifier and the pipes (module 7), under the word and moving with it.
        const purifier = createPurifier({
          letters: tanks.letters,
          quality,
          camera,
          colours: { glow: readTankColours(canvas).top },
        });
        tanks.group.add(purifier.group);
        callbacks.add((_delta, elapsed) => purifier.update(elapsed));
        resizeCallbacks.add(purifier.resize);
        purifier.resize(size);
        // Bloom around the lamp and the clean water (module 12).
        if (quality === 'high') {
          bloom = createBloom(renderer, scene, camera);
          resizeCallbacks.add((info) => bloom?.resize(info));
          bloom.resize(size);
        }
        // The fish (module 5), inside the tanks and moving with them.
        if (options.fish?.length) {
          const fish = createFish({
            letters: tanks.letters,
            plan: options.fish,
            quality,
            pipes: purifier.pipes, // so a fish can now and then hop to a neighbouring letter
          });
          if (fish.placed.length) {
            tanks.group.add(fish.group);
            callbacks.add((_delta, elapsed) => fish.update(elapsed));
            // The pipes stretch round the fish travelling in them, so this comes after the fish move.
            callbacks.add(() => purifier.swell(fish.hops?.bulges ?? []));
            if (options.pointer) {
              const touch = createInteraction({ ...options.pointer, canvas, camera, fish });
              interaction = touch;
              callbacks.add((_delta, elapsed) => touch.update(elapsed));
            }
            options.onFishReady?.();
          } else {
            fish.geometry.dispose();
            fish.material.dispose();
          }
        }
        // The quality guard (module 12): what to give up on a slow machine, in order.
        const steps: QualityStep[] = [];
        const step = (name: string, apply: () => void) =>
          steps.push({
            name,
            apply: () => {
              apply();
              canvas.dataset.quality = name;
            },
          });
        if (bloom) {
          step('no-bloom', () => {
            bloom?.dispose();
            bloom = undefined;
          });
        }
        if (pixelRatioFor(window.devicePixelRatio) > 1) {
          step('low-res', () => {
            ratioCap = 1;
            resize();
          });
        }
        if (quality === 'high') step('plain-glass', () => tanks.simplify());
        canvas.dataset.quality = 'full';
        const guard = createQualityGuard(steps);
        callbacks.add((delta) => guard.frame(delta));
        options.onNameReady?.();
      })
      .catch((error: unknown) => {
        // Not fatal: the HTML name is still there. But a missing font file is a deploy mistake
        // worth seeing in the console.
        console.warn('Welcome: the glass letters could not be loaded.', error);
      });
  }

  if (!document.hidden) start();

  return {
    scene,
    camera,
    renderer,
    get frames() {
      return frames;
    },
    onFrame(callback) {
      callbacks.add(callback);
      return () => void callbacks.delete(callback);
    },
    onResize(callback) {
      resizeCallbacks.add(callback);
      callback(size);
      return () => void resizeCallbacks.delete(callback);
    },
    dispose() {
      if (disposed) return;
      stop();
      disposed = true;
      document.removeEventListener('visibilitychange', onVisibility);
      // Before the context is let go below, which would otherwise look like losing it.
      canvas.removeEventListener('webglcontextlost', onContextLost);
      observer.disconnect();
      interaction?.dispose();
      callbacks.clear();
      resizeCallbacks.clear();
      bloom?.dispose();
      disposeTree(scene);
      environment?.dispose(); // the reflection map is not part of any material
      scene.environment = null;
      renderer.dispose();
      // Browsers only allow a handful of live WebGL contexts, so let this one go (unless the
      // browser has taken it already).
      if (!lost) renderer.forceContextLoss();
    },
  };
}
