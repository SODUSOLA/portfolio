import { describe, expect, it, vi } from 'vitest';
import type * as Three from 'three';
import type { Mesh, MeshBasicMaterial, ShaderMaterial } from 'three';

// A real reflection map needs a real GPU; this stand-in records what it is asked.
const pmrem = vi.hoisted(() => ({
  fromScene: vi.fn(),
  dispose: vi.fn(),
  targetDispose: vi.fn(),
  rooms: [] as unknown[],
}));
vi.mock('three', async (importOriginal) => {
  const three = await importOriginal<typeof Three>();
  class FakePMREMGenerator {
    fromScene(room: unknown, sigma: number) {
      pmrem.fromScene(room, sigma);
      pmrem.rooms.push(room);
      return { texture: { isFakeTexture: true }, dispose: pmrem.targetDispose };
    }
    dispose = pmrem.dispose;
  }
  return { ...three, PMREMGenerator: FakePMREMGenerator };
});

import { BufferGeometry } from 'three';
import { DEFAULT_WATER } from './ocean';
import { buildEnvironmentRoom, createUnderwaterEnvironment } from './environment';

describe('buildEnvironmentRoom', () => {
  it('is a gradient shell with a handful of bright strips of surface light', () => {
    const room = buildEnvironmentRoom(DEFAULT_WATER);
    expect(room.getObjectByName('room-shell')).toBeDefined();
    const strips = room.children.filter((child) => child.name === 'room-strip');
    expect(strips).toHaveLength(5);
    // The light is above the middle of the room, like the surface.
    for (const strip of strips) expect(strip.position.y).toBeGreaterThan(0);
  });

  it('makes the strips brighter than white, so glints show on the glass', () => {
    const room = buildEnvironmentRoom(DEFAULT_WATER);
    const strip = room.children.find((child) => child.name === 'room-strip') as Mesh;
    const { r, g, b } = (strip.material as MeshBasicMaterial).color;
    expect(Math.max(r, g, b)).toBeGreaterThan(1);
  });

  it('takes its colours from the water, not from fixed values', () => {
    const red = buildEnvironmentRoom({ top: '#ff0000', bottom: '#ff0000', glow: '#ff0000' });
    const shell = red.getObjectByName('room-shell') as Mesh;
    const top = (shell.material as ShaderMaterial).uniforms.uTop!.value;
    expect(top.r).toBeGreaterThan(top.g);
    expect(top.r).toBeGreaterThan(top.b);
  });
});

describe('createUnderwaterEnvironment', () => {
  it('bakes the room into a reflection map and gives back its texture', () => {
    pmrem.fromScene.mockClear();
    pmrem.dispose.mockClear();
    const environment = createUnderwaterEnvironment({} as Three.WebGLRenderer, DEFAULT_WATER);
    expect(pmrem.fromScene).toHaveBeenCalledTimes(1);
    expect(environment.texture).toEqual({ isFakeTexture: true });
    // The generator is only needed for the one drawing.
    expect(pmrem.dispose).toHaveBeenCalledTimes(1);
  });

  it('frees the throwaway room straight away, and the map when told to', () => {
    pmrem.targetDispose.mockClear();
    const freed = vi.spyOn(BufferGeometry.prototype, 'dispose');
    const environment = createUnderwaterEnvironment({} as Three.WebGLRenderer, DEFAULT_WATER);
    // The shell and the five strips: six geometries given back before the function even returns.
    expect(freed).toHaveBeenCalledTimes(6);
    freed.mockRestore();
    expect(pmrem.targetDispose).not.toHaveBeenCalled();
    environment.dispose();
    expect(pmrem.targetDispose).toHaveBeenCalledTimes(1);
  });
});
