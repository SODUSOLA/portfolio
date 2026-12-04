import { Vector3, type PerspectiveCamera } from 'three';
import type { Fish } from './fish';

/**
 * Touching the swimmers (Amendment 4, module 11).
 *
 *  - Pointing at one with a mouse, or tapping one on a tablet, picks the nearest: it stops, grows
 *    so its logo can be read, and its name appears beside it.
 *  - Clicking or tapping Python calls out NumPy, and JavaScript calls out Node.js (see
 *    `fish-settings.ts`).
 *  - A mouse that sweeps past quickly sends the swimmers nearby darting away. Moved slowly, it can
 *    catch any of them.
 *
 * Dragging up still enters the site, wherever the drag starts: only a press that stays put counts
 * as a click or a tap. All of this is decoration on top of the page, which lists the same skills in
 * text, so there is no keyboard version of it.
 */

/** How near the pointer has to be to a swimmer's middle, in pixels (a finger is less exact). */
export const REACH = { mouse: 18, touch: 28 } as const;
/** A press that moves further than this is a drag, not a click or a tap (as in `Welcome.tsx`). */
export const TAP_SLOP = 8;
/** A press held longer than this is not a click or a tap either (milliseconds). */
export const TAP_TIME = 700;
/** A tapped swimmer stays big, with its name, for this many seconds. */
export const TAP_SHOW = 4;
/** A mouse faster than this (pixels per millisecond) startles the swimmers... */
export const SCARE_SPEED = 1.2;
/** ...that are this near to it, in pixels. */
export const SCARE_RADIUS = 80;
/** The speed is measured over at least this long, so a single jittery step does not count. */
const SPEED_WINDOW = 16;
/** After a pause this long the mouse is starting afresh. */
const SPEED_RESET = 200;
/** The swimmer being looked at stays picked while the pointer is within this much of its reach. */
const KEEP = 1.25;
/** Space between a swimmer and its name, in pixels; and how near the top the name may go. */
const LABEL_GAP = 8;
const LABEL_TOP = 48;

export interface InteractionOptions {
  /** The element that hears the pointer: the whole welcome screen. */
  target: HTMLElement;
  /** The canvas the swimmers are drawn on, to turn page positions into canvas positions. */
  canvas: HTMLCanvasElement;
  camera: PerspectiveCamera;
  fish: Fish;
  /** The element that shows the name. It must be positioned from the canvas's top-left corner. */
  label: HTMLElement;
}

export interface Interaction {
  /** Call every frame, after the swimmers have moved. */
  update(elapsed: number): void;
  dispose(): void;
}

interface ScreenSight {
  x: number;
  y: number;
  radius: number;
}

export function createInteraction({
  target,
  canvas,
  camera,
  fish,
  label,
}: InteractionOptions): Interaction {
  const middle = new Vector3();
  const side = new Vector3();

  let now = 0;
  /** When a tapped swimmer is let go; unset while a mouse is doing the looking. */
  let expires: number | undefined;
  let press: { x: number; y: number; time: number; moved: boolean; button: boolean } | undefined;
  let trail: { x: number; y: number; time: number } | undefined;
  /** Which swimmer the label is written for. */
  let shown: number | null = null;

  const size = () => ({
    width: Math.max(canvas.clientWidth, 1),
    height: Math.max(canvas.clientHeight, 1),
  });
  const local = (event: PointerEvent) => {
    const area = canvas.getBoundingClientRect();
    return { x: event.clientX - area.left, y: event.clientY - area.top };
  };
  const isTouch = (event: PointerEvent) => event.pointerType === 'touch';
  const onButton = (event: PointerEvent) =>
    event.target instanceof Element && event.target.closest('button') !== null;

  /** Where a swimmer is on the canvas, in pixels. */
  function onScreen(index: number): ScreenSight | null {
    const sight = fish.sight(index, middle);
    if (!sight) return null;
    const { width, height } = size();
    fish.group.updateWorldMatrix(true, false);
    camera.updateMatrixWorld();
    side.copy(sight.position);
    side.x += sight.radius;
    side.applyMatrix4(fish.group.matrixWorld).project(camera);
    middle.applyMatrix4(fish.group.matrixWorld).project(camera);
    return {
      x: ((middle.x + 1) / 2) * width,
      y: ((1 - middle.y) / 2) * height,
      radius: (Math.abs(side.x - middle.x) / 2) * width,
    };
  }

  /** How far the point is from a swimmer, if it is within reach of it. */
  function within(index: number, x: number, y: number, reach: number): number | null {
    const at = onScreen(index);
    if (!at) return null;
    const distance = Math.hypot(at.x - x, at.y - y);
    return distance <= Math.max(reach, at.radius) ? distance : null;
  }

  /** The swimmer being looked at if the point is still on it, otherwise the nearest in reach. */
  function pick(x: number, y: number, reach: number): number | null {
    const current = fish.selected;
    if (current !== null && within(current, x, y, reach * KEEP) !== null) return current;
    let best: number | null = null;
    let nearest = Infinity;
    for (let index = 0; index < fish.placed.length; index += 1) {
      const distance = within(index, x, y, reach);
      if (distance !== null && distance < nearest) {
        best = index;
        nearest = distance;
      }
    }
    return best;
  }

  function scare(x: number, y: number) {
    fish.select(null);
    for (let index = 0; index < fish.placed.length; index += 1) {
      const at = onScreen(index);
      if (!at || Math.hypot(at.x - x, at.y - y) > SCARE_RADIUS) continue;
      // Directly away from the pointer. The screen counts downwards, the tanks upwards.
      fish.swim.startle(index, at.x - x || 1, y - at.y);
    }
  }

  /** Is the mouse sweeping past? */
  function sweeping(x: number, y: number, time: number): boolean {
    if (!trail || time - trail.time > SPEED_RESET) {
      trail = { x, y, time };
      return false;
    }
    const passed = time - trail.time;
    if (passed < SPEED_WINDOW) return false;
    const speed = Math.hypot(x - trail.x, y - trail.y) / passed;
    trail = { x, y, time };
    return speed > SCARE_SPEED;
  }

  function onMove(event: PointerEvent) {
    const { x, y } = local(event);
    if (press && Math.hypot(x - press.x, y - press.y) > TAP_SLOP) press.moved = true;
    if (isTouch(event)) return; // a finger does not hover
    if (press?.moved) {
      fish.select(null); // dragging the screen up, not looking at anyone
      return;
    }
    if (press) return;
    expires = undefined;
    if (sweeping(x, y, event.timeStamp)) scare(x, y);
    else fish.select(onButton(event) ? null : pick(x, y, REACH.mouse));
  }

  function onDown(event: PointerEvent) {
    if (event.button > 0) return;
    press = { ...local(event), time: event.timeStamp, moved: false, button: onButton(event) };
  }

  function onUp(event: PointerEvent) {
    const start = press;
    press = undefined;
    if (!start || start.moved || start.button || event.timeStamp - start.time > TAP_TIME) return;
    const { x, y } = local(event);
    if (Math.hypot(x - start.x, y - start.y) > TAP_SLOP) return;
    const touch = isTouch(event);
    const index = pick(x, y, touch ? REACH.touch : REACH.mouse);
    fish.select(index);
    expires = touch ? now + TAP_SHOW : undefined;
    if (index !== null) fish.spawn(index);
  }

  function onCancel() {
    press = undefined;
  }

  function onLeave(event: PointerEvent) {
    // A finger "leaves" every time it lifts; only a mouse going away means it has stopped looking.
    if (isTouch(event)) return;
    trail = undefined;
    fish.select(null);
  }

  function write(index: number) {
    const { name, description } = fish.about(index);
    const title = document.createElement('strong');
    title.textContent = name;
    label.replaceChildren(title);
    if (description) {
      const line = document.createElement('span');
      line.textContent = description;
      label.append(line);
    }
  }

  function showLabel() {
    const index = fish.selected;
    const at = index === null ? null : onScreen(index);
    target.toggleAttribute('data-pick', at !== null);
    label.hidden = at === null;
    if (index === null || !at) {
      shown = null;
      return;
    }
    if (shown !== index) {
      write(index);
      shown = index;
    }
    const { width } = size();
    const half = label.offsetWidth / 2;
    const x = Math.min(Math.max(at.x, half + LABEL_GAP), width - half - LABEL_GAP);
    // Above the swimmer, unless that is off the top of the screen.
    const above = at.y - at.radius - LABEL_GAP;
    const low = above < LABEL_TOP;
    const y = low ? at.y + at.radius + LABEL_GAP : above;
    label.style.transform = `translate(${x}px, ${y}px) translate(-50%, ${low ? '0' : '-100%'})`;
  }

  target.addEventListener('pointermove', onMove);
  target.addEventListener('pointerdown', onDown);
  target.addEventListener('pointerup', onUp);
  target.addEventListener('pointercancel', onCancel);
  target.addEventListener('pointerleave', onLeave);

  return {
    update(elapsed) {
      now = elapsed;
      if (expires !== undefined && elapsed >= expires) {
        expires = undefined;
        fish.select(null);
      }
      showLabel();
    },
    dispose() {
      target.removeEventListener('pointermove', onMove);
      target.removeEventListener('pointerdown', onDown);
      target.removeEventListener('pointerup', onUp);
      target.removeEventListener('pointercancel', onCancel);
      target.removeEventListener('pointerleave', onLeave);
      target.removeAttribute('data-pick');
      label.hidden = true;
      label.replaceChildren();
    },
  };
}
