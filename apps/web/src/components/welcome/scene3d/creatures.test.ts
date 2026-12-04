import {
  CustomBlending,
  PerspectiveCamera,
  ShapeGeometry,
  type InstancedMesh,
  type Mesh,
  type ShaderMaterial,
  type Shape,
} from 'three';
import { describe, expect, it } from 'vitest';
import {
  CREATURES,
  CREATURE_FADE_SECONDS,
  SHOAL_COUNT,
  createCreatures,
  creaturesFor,
  minnowShape,
  positionAt,
  rayShape,
  whaleShape,
} from './creatures';
import { visibleSize } from './ocean';

const camera = () => {
  const c = new PerspectiveCamera(45, 1.6, 0.1, 400);
  c.position.z = 30;
  return c;
};
const size = { width: 1440, height: 900, aspect: 1.6, pixelRatio: 1 };
const kinds = (quality: 'high' | 'low') => creaturesFor(quality).map((c) => c.kind);

describe('who swims', () => {
  it('is a whale, two rays and one distant shoal', () => {
    expect(kinds('high').sort()).toEqual(['ray', 'ray', 'shoal', 'whale']);
  });

  it('is fewer on a tablet: one ray, and a smaller shoal', () => {
    expect(kinds('low').sort()).toEqual(['ray', 'shoal', 'whale']);
    expect(SHOAL_COUNT.low).toBeLessThan(SHOAL_COUNT.high);
  });

  it('keeps well behind the name, faint, and clear of it when the page opens', () => {
    for (const creature of CREATURES) {
      expect(creature.z).toBeLessThan(-20);
      expect(creature.opacity).toBeLessThanOrEqual(0.65);
      expect(Math.abs(creature.y)).toBeGreaterThan(0.2); // the name is in the middle
      expect(Math.abs(creature.startX)).toBeLessThan(0.5); // in view straight away
    }
  });
});

describe('positionAt', () => {
  it('crosses the screen very slowly: well over a minute', () => {
    for (const creature of CREATURES) {
      expect(1 / creature.speed).toBeGreaterThan(60);
      const moved = positionAt(creature, 1) - creature.startX;
      expect(moved).toBeCloseTo(creature.direction * creature.speed, 9);
    }
  });

  it('only comes round again once it is completely out of sight', () => {
    for (const creature of CREATURES) {
      const edge = 0.5 + creature.width / 2;
      let before = positionAt(creature, 0);
      let jumps = 0;
      for (let t = 1; t < 600; t += 1) {
        const x = positionAt(creature, t);
        expect(Math.abs(x)).toBeLessThanOrEqual(edge + 1e-9);
        if (Math.abs(x - before) > 0.5) {
          jumps += 1;
          // Both before and after the jump it was off the screen, or all but.
          expect(Math.abs(x)).toBeGreaterThan(edge - creature.speed - 1e-9);
          expect(Math.abs(before)).toBeGreaterThan(edge - creature.speed - 1e-9);
        }
        before = x;
      }
      expect(jumps).toBeGreaterThan(0);
    }
  });
});

describe('the outlines', () => {
  const box = (shape: Shape) => {
    const geometry = new ShapeGeometry(shape, 10);
    geometry.computeBoundingBox();
    return { geometry, ...geometry.boundingBox! };
  };

  it('are each about one long, with points all along them to bend', () => {
    for (const shape of [whaleShape(), rayShape(), minnowShape()]) {
      const { min, max, geometry } = box(shape);
      expect(max.x - min.x).toBeGreaterThan(0.95);
      expect(max.x - min.x).toBeLessThan(1.05);
      expect(geometry.getAttribute('position').count).toBeGreaterThan(40);
      expect(geometry.index!.count).toBeGreaterThan(100); // it triangulated
    }
  });

  it('gives the ray wings that are the same on both sides', () => {
    const { min, max } = box(rayShape());
    expect(max.y).toBeCloseTo(-min.y, 3);
    expect(max.y - min.y).toBeGreaterThan(0.8);
  });
});

describe('createCreatures', () => {
  const make = (quality: 'high' | 'low' = 'high') => {
    const creatures = createCreatures({ camera: camera(), quality });
    creatures.resize(size);
    return creatures;
  };
  const materialOf = (mesh: unknown) => (mesh as Mesh).material as ShaderMaterial;

  it('adds one thing per creature, and the shoal as one instanced mesh', () => {
    const high = make().group;
    expect(high.children.map((c) => c.name).sort()).toEqual(['ray', 'ray', 'shoal', 'whale']);
    const shoal = high.getObjectByName('shoal') as InstancedMesh;
    expect(shoal.isInstancedMesh).toBe(true);
    expect(shoal.count).toBe(SHOAL_COUNT.high);
    expect(shoal.geometry.getAttribute('aPhase').count).toBe(SHOAL_COUNT.high);
    const low = make('low').group;
    expect(low.children).toHaveLength(3);
    expect((low.getObjectByName('shoal') as InstancedMesh).count).toBe(SHOAL_COUNT.low);
  });

  it('is drawn after the water and before the glass, blended, and hides nothing', () => {
    for (const mesh of make().group.children) {
      const material = materialOf(mesh);
      expect(mesh.renderOrder).toBeGreaterThan(-10); // the backdrop
      expect(mesh.renderOrder).toBeLessThan(0);
      // In the solid pass, so the glass can bend them, but blended so they stay faint.
      expect(material.transparent).toBe(false);
      expect(material.blending).toBe(CustomBlending);
      expect(material.depthWrite).toBe(false);
    }
  });

  it('is sized and placed to suit the screen', () => {
    const creatures = make();
    creatures.update(0);
    const whale = creatures.group.getObjectByName('whale')!;
    const setting = CREATURES.find((c) => c.kind === 'whale')!;
    const screen = visibleSize(camera(), size.aspect, setting.z);
    expect(whale.position.x).toBeCloseTo(setting.startX * screen.width, 6);
    expect(whale.scale.y).toBeCloseTo(setting.width * screen.width, 6);
    creatures.resize({ ...size, width: 820, aspect: 0.7 });
    expect(whale.scale.y).toBeCloseTo(
      setting.width * visibleSize(camera(), 0.7, setting.z).width,
      6,
    );
  });

  it('faces each one the way it is swimming', () => {
    const creatures = make();
    const settings = creaturesFor('high');
    creatures.group.children.forEach((mesh, index) => {
      expect(Math.sign(mesh.scale.x)).toBe(settings[index]!.direction);
    });
  });

  it('fades in, then swims on slowly', () => {
    const creatures = make();
    const whale = creatures.group.getObjectByName('whale')!;
    const uniforms = materialOf(whale).uniforms;
    creatures.update(0);
    expect(uniforms.uReveal!.value).toBe(0);
    const start = whale.position.x;
    creatures.update(CREATURE_FADE_SECONDS);
    expect(uniforms.uReveal!.value).toBe(1);
    expect(uniforms.uTime!.value).toBe(CREATURE_FADE_SECONDS);
    const screen = visibleSize(camera(), size.aspect, -40).width;
    expect(whale.position.x).toBeGreaterThan(start);
    expect(whale.position.x - start).toBeLessThan(screen * 0.05);
  });

  it('carries no words: no names and no labels', () => {
    make().group.traverse((object) => {
      expect(Object.keys(object.userData)).toEqual([]);
      const material = (object as Mesh).material as ShaderMaterial | undefined;
      if (material) {
        for (const uniform of Object.values(material.uniforms)) {
          expect((uniform.value as { isTexture?: boolean }).isTexture).toBeUndefined();
        }
      }
    });
  });
});
