import {
  AdditiveBlending,
  HalfFloatType,
  ShaderMaterial,
  Vector2,
  WebGLRenderTarget,
  type PerspectiveCamera,
  type Scene,
  type WebGLRenderer,
} from 'three';
import { FullScreenQuad } from 'three/addons/postprocessing/Pass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import type { ResizeInfo } from './ocean';

/**
 * Bloom (Amendment 4, module 12): light spilling softly around the things that shine.
 *
 * Only what is put on `GLOW_LAYER` blooms: the purifier's lamp and the clean water in the pipes.
 * Blooming the whole picture would make the white logo badges and the glass edges glow too, and
 * blur the very things a visitor is meant to read. So, after the scene is drawn as usual:
 *
 *  1. the glowing things alone are drawn into a small hidden picture;
 *  2. Three.js's bloom pass blurs that at several sizes;
 *  3. the blur is added on top of what is already on screen.
 *
 * It costs extra drawing every frame, so only desktop has it, and it is the first thing the
 * quality guard (`quality.ts`) switches off on a slow machine.
 */

/** Objects on this layer (as well as the usual one) are the ones that glow. */
export const GLOW_LAYER = 1;

export const BLOOM = {
  /** The hidden picture's size, compared with the canvas's size on the page. */
  scale: 0.5,
  strength: 1.1,
  /** How far the light spreads (0 to 1). */
  radius: 0.4,
} as const;

const VERTEX = /* glsl */ `
  varying vec2 vUv;
  void main() {
    vUv = uv;
    gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
  }
`;

const FRAGMENT = /* glsl */ `
  uniform sampler2D uHalo;
  varying vec2 vUv;
  void main() {
    gl_FragColor = vec4(texture2D(uHalo, vUv).rgb, 1.0);
  }
`;

export interface Bloom {
  /** Call every frame, straight after the scene has been drawn to the screen. */
  render(): void;
  /** Call whenever the canvas changes size. */
  resize(info: ResizeInfo): void;
  dispose(): void;
}

export function createBloom(
  renderer: WebGLRenderer,
  scene: Scene,
  camera: PerspectiveCamera,
): Bloom {
  const glowing = new WebGLRenderTarget(1, 1, { type: HalfFloatType });
  // A threshold of 0: everything in the hidden picture is meant to glow.
  const pass = new UnrealBloomPass(new Vector2(1, 1), BLOOM.strength, BLOOM.radius, 0);
  const material = new ShaderMaterial({
    // The pass leaves the finished blur, without the sharp originals, in its first target.
    uniforms: { uHalo: { value: pass.renderTargetsHorizontal[0]!.texture } },
    vertexShader: VERTEX,
    fragmentShader: FRAGMENT,
    blending: AdditiveBlending,
    transparent: true,
    depthTest: false,
    depthWrite: false,
  });
  const screen = new FullScreenQuad(material);

  return {
    render() {
      const layers = camera.layers.mask;
      camera.layers.set(GLOW_LAYER);
      renderer.setRenderTarget(glowing);
      renderer.render(scene, camera);
      camera.layers.mask = layers;

      pass.render(renderer, glowing, glowing, 0, false);

      // Add the blur on top: the picture already on screen must not be cleared first.
      const clears = renderer.autoClear;
      renderer.autoClear = false;
      renderer.setRenderTarget(null);
      screen.render(renderer);
      renderer.autoClear = clears;
    },

    resize({ width, height }) {
      const w = Math.max(Math.round(width * BLOOM.scale), 1);
      const h = Math.max(Math.round(height * BLOOM.scale), 1);
      glowing.setSize(w, h);
      pass.setSize(w, h);
    },

    dispose() {
      glowing.dispose();
      pass.dispose();
      material.dispose();
      screen.dispose();
    },
  };
}
