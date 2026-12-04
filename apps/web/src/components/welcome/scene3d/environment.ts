import {
  BackSide,
  Color,
  Mesh,
  MeshBasicMaterial,
  PlaneGeometry,
  PMREMGenerator,
  Scene,
  ShaderMaterial,
  SphereGeometry,
  type Texture,
  type WebGLRenderer,
} from 'three';
import type { WaterColours } from './ocean';

/**
 * What the glass reflects (Amendment 4, module 3). Glass with nothing to reflect looks like
 * nothing at all, and a photo-based environment would be a big download and the wrong colours. So
 * this draws a tiny underwater "room" once (a teal gradient with a few bright strips of surface
 * light) and bakes it into a reflection map. It costs a few milliseconds at startup and no network.
 *
 * It is lit from above, like the ocean's light beams, so the glints on the letters match them.
 */

export interface UnderwaterEnvironment {
  /** Assign to `scene.environment`. */
  readonly texture: Texture;
  /** Free the reflection map. */
  dispose(): void;
}

/** How bright the light strips are. Above 1 on purpose: the map is high-dynamic-range. */
const STRIP_BRIGHTNESS = 5;

/** Where the light strips hang (x, z, width, tilt), as seen from the middle of the room. */
const STRIPS = [
  { x: -14, z: -6, width: 3, tilt: 0.2 },
  { x: -4, z: -14, width: 5, tilt: -0.1 },
  { x: 8, z: -8, width: 2.5, tilt: 0.15 },
  { x: 15, z: -2, width: 4, tilt: -0.25 },
  { x: 0, z: 14, width: 3, tilt: 0 },
] as const;

const ROOM_VERTEX = /* glsl */ `
  varying vec3 vDirection;
  void main() {
    vDirection = normalize(position);
    gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
  }
`;

const ROOM_FRAGMENT = /* glsl */ `
  varying vec3 vDirection;
  uniform vec3 uTop;
  uniform vec3 uBottom;
  void main() {
    // Straight up is the surface colour, straight down the deep.
    gl_FragColor = vec4(mix(uBottom, uTop, smoothstep(-0.6, 0.9, vDirection.y)), 1.0);
  }
`;

/** Builds the (small, throwaway) room the reflection map is drawn from. */
export function buildEnvironmentRoom(colours: WaterColours): Scene {
  const room = new Scene();

  // The room's colours are plain shader output, so give them as raw sRGB floats via `Color`.
  const top = new Color(colours.top).lerp(new Color(colours.glow), 0.35);
  const bottom = new Color(colours.bottom).lerp(new Color(colours.top), 0.25);
  const shell = new Mesh(
    new SphereGeometry(40, 32, 16),
    new ShaderMaterial({
      vertexShader: ROOM_VERTEX,
      fragmentShader: ROOM_FRAGMENT,
      uniforms: { uTop: { value: top }, uBottom: { value: bottom } },
      side: BackSide,
    }),
  );
  shell.name = 'room-shell';
  room.add(shell);

  const light = new Color(colours.glow)
    .lerp(new Color('#ffffff'), 0.5)
    .multiplyScalar(STRIP_BRIGHTNESS);
  for (const strip of STRIPS) {
    const mesh = new Mesh(
      new PlaneGeometry(strip.width, 30),
      new MeshBasicMaterial({ color: light, toneMapped: false }),
    );
    mesh.position.set(strip.x, 24, strip.z);
    mesh.rotation.set(Math.PI / 2, 0, strip.tilt); // lying flat, up high, like the surface
    mesh.name = 'room-strip';
    room.add(mesh);
  }
  return room;
}

/** Bakes the room into a reflection map. Needs a real WebGL renderer. */
export function createUnderwaterEnvironment(
  renderer: WebGLRenderer,
  colours: WaterColours,
): UnderwaterEnvironment {
  const room = buildEnvironmentRoom(colours);
  const generator = new PMREMGenerator(renderer);
  const target = generator.fromScene(room, 0.04);
  generator.dispose();

  // The room is only needed for this one drawing.
  room.traverse((object) => {
    const item = object as Mesh;
    item.geometry?.dispose();
    (item.material as ShaderMaterial | MeshBasicMaterial | undefined)?.dispose();
  });

  return { texture: target.texture, dispose: () => target.dispose() };
}
