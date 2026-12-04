import { PerspectiveCamera, Scene, type WebGLRenderTarget, type WebGLRenderer } from 'three';
import { describe, expect, it, vi } from 'vitest';
import { BLOOM, GLOW_LAYER, createBloom } from './bloom';

/** Records what is drawn where, standing in for the graphics card. */
function setup() {
  const scene = new Scene();
  const camera = new PerspectiveCamera();
  const drawn: Array<{ what: unknown; into: WebGLRenderTarget | null; layers: number }> = [];
  let target: WebGLRenderTarget | null = null;
  const renderer = {
    autoClear: true,
    setRenderTarget: vi.fn((next: WebGLRenderTarget | null) => (target = next)),
    getRenderTarget: () => target,
    render: vi.fn((what: unknown) => {
      drawn.push({ what, into: target, layers: camera.layers.mask });
    }),
    clear: vi.fn(),
    getClearColor: vi.fn(),
    getClearAlpha: vi.fn(() => 0),
    setClearColor: vi.fn(),
    state: { buffers: { stencil: { setTest: vi.fn() } } },
  };
  const bloom = createBloom(renderer as unknown as WebGLRenderer, scene, camera);
  bloom.resize({ width: 1440, height: 900, aspect: 1.6, pixelRatio: 1.5 });
  return { scene, camera, renderer, drawn, bloom };
}

describe('createBloom', () => {
  it('draws only the glowing layer into a smaller hidden picture', () => {
    const { scene, drawn, bloom } = setup();
    bloom.render();
    const first = drawn[0]!;
    expect(first.what).toBe(scene);
    expect(first.layers).toBe(1 << GLOW_LAYER);
    expect(first.into!.width).toBe(1440 * BLOOM.scale);
    expect(first.into!.height).toBe(900 * BLOOM.scale);
    expect(drawn.filter((d) => d.what === scene)).toHaveLength(1);
  });

  it('finishes by adding the blur to the screen, without clearing what is there', () => {
    const { renderer, drawn, bloom } = setup();
    let clearing: boolean | undefined;
    renderer.render.mockImplementation(() => {
      if (renderer.getRenderTarget() === null) clearing = renderer.autoClear;
    });
    bloom.render();
    expect(renderer.getRenderTarget()).toBeNull();
    expect(clearing).toBe(false);
    expect(drawn).toBeDefined();
  });

  it('leaves the camera and the renderer as it found them', () => {
    const { camera, renderer, bloom } = setup();
    const layers = camera.layers.mask;
    bloom.render();
    expect(camera.layers.mask).toBe(layers);
    expect(renderer.autoClear).toBe(true);
  });

  it('frees its pictures', () => {
    const { drawn, bloom } = setup();
    bloom.render();
    const dispose = vi.spyOn(drawn[0]!.into!, 'dispose');
    bloom.dispose();
    expect(dispose).toHaveBeenCalled();
  });
});
