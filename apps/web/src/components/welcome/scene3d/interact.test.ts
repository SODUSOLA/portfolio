import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { PerspectiveCamera, Vector3 } from 'three';
import { FontLoader } from 'three/addons/loaders/FontLoader.js';
import { afterEach, describe, expect, it } from 'vitest';
import type { SkillCategory } from '@portfolio/shared';
import { createFish } from './fish';
import { planFish } from './fish-settings';
import { TAP_SHOW, TAP_TIME, createInteraction, type Interaction } from './interact';
import { visibleSize } from './ocean';
import { createTanks, fallbackBox } from './tanks';

const font = new FontLoader().parse(
  JSON.parse(
    readFileSync(
      join(__dirname, '../../../../public/fonts/anton-tall-letters.typeface.json'),
      'utf8',
    ),
  ),
);
const skills = JSON.parse(
  readFileSync(join(__dirname, '../../../../../api/src/content/skills.json'), 'utf8'),
) as SkillCategory[];
const plan = planFish(skills);

const WIDTH = 1440;
const HEIGHT = 900;
const opened: Interaction[] = [];
afterEach(() => {
  opened.splice(0).forEach((interaction) => interaction.dispose());
  document.body.replaceChildren();
});

/** The real letters and swimmers on a desktop-sized screen, with the pointer wired up. */
function screen() {
  const camera = new PerspectiveCamera(45, WIDTH / HEIGHT, 0.1, 400);
  camera.position.z = 30;
  camera.updateProjectionMatrix();
  const tanks = createTanks({ font, lines: ['OLUWASEMILORE'], quality: 'high' });
  tanks.layout(fallbackBox(visibleSize(camera, WIDTH / HEIGHT, 0)));
  const fish = createFish({ letters: tanks.letters, plan, quality: 'high' });
  tanks.group.add(fish.group);

  const target = document.createElement('div');
  const canvas = document.createElement('canvas');
  const label = document.createElement('div');
  const button = document.createElement('button');
  label.hidden = true;
  target.append(canvas, label, button);
  document.body.append(target);
  Object.defineProperty(canvas, 'clientWidth', { value: WIDTH });
  Object.defineProperty(canvas, 'clientHeight', { value: HEIGHT });
  const interaction = createInteraction({ target, canvas, camera, fish, label });
  opened.push(interaction);

  let now = 0;
  const to = (time: number) => {
    for (; now <= time; now += 0.1) {
      tanks.update(now);
      fish.update(now);
      interaction.update(now);
    }
  };
  to(12); // every tank full, every swimmer in view

  /** Where a swimmer is on the screen. */
  const where = (index: number) => {
    const sight = fish.sight(index, new Vector3())!;
    fish.group.updateWorldMatrix(true, false);
    camera.updateMatrixWorld();
    const p = sight.position.applyMatrix4(fish.group.matrixWorld).project(camera);
    return { x: ((p.x + 1) / 2) * WIDTH, y: ((1 - p.y) / 2) * HEIGHT };
  };

  let clock = 1000;
  /** A pointer event; `after` is how many milliseconds since the one before. */
  const send = (
    type: string,
    at: { x: number; y: number },
    { pointerType = 'mouse', after = 500, on = target as Element } = {},
  ) => {
    clock += after;
    const event = new MouseEvent(type, { clientX: at.x, clientY: at.y, bubbles: true, button: 0 });
    Object.defineProperty(event, 'pointerType', { value: pointerType });
    Object.defineProperty(event, 'timeStamp', { value: clock });
    on.dispatchEvent(event);
  };
  const hover = (index: number) => send('pointermove', where(index));
  const tap = (at: { x: number; y: number }, pointerType = 'mouse') => {
    send('pointerdown', at, { pointerType });
    send('pointerup', at, { pointerType, after: 80 });
  };
  const named = (name: string) => fish.placed.findIndex((placed) => placed.name === name);
  const count = (name: string) => fish.placed.filter((placed) => placed.name === name).length;

  return { fish, target, label, button, interaction, to, where, send, hover, tap, named, count };
}

/** A spot well away from the name. */
const OPEN_WATER = { x: 40, y: 40 };

describe('pointing with a mouse', () => {
  it('picks the swimmer under it: held, named, and shown as clickable', () => {
    const s = screen();
    const index = s.named('Python');
    s.hover(index);
    s.to(13);
    expect(s.fish.selected).toBe(index);
    expect(s.label.hidden).toBe(false);
    expect(s.label.textContent).toBe('Python');
    expect(s.label.style.transform).toMatch(/^translate\(/);
    expect(s.target.hasAttribute('data-pick')).toBe(true);
  });

  it('lets go when it moves away to open water', () => {
    const s = screen();
    s.hover(s.named('Python'));
    s.to(13);
    s.send('pointermove', OPEN_WATER, { after: 2000 });
    s.to(13.5);
    expect(s.fish.selected).toBeNull();
    expect(s.label.hidden).toBe(true);
    expect(s.target.hasAttribute('data-pick')).toBe(false);
  });

  it('stays on the same one through small movements', () => {
    const s = screen();
    const index = s.named('Docker');
    s.hover(index);
    s.to(13);
    const at = s.where(index);
    s.send('pointermove', { x: at.x + 6, y: at.y - 4 }, { after: 100 });
    expect(s.fish.selected).toBe(index);
  });

  it('lets go when the mouse leaves the window', () => {
    const s = screen();
    s.hover(s.named('Python'));
    s.send('pointerleave', OPEN_WATER);
    expect(s.fish.selected).toBeNull();
  });

  it('picks nobody over the "swipe up" button', () => {
    const s = screen();
    s.send('pointermove', s.where(s.named('Python')), { on: s.button });
    expect(s.fish.selected).toBeNull();
  });
});

describe('clicking and tapping', () => {
  it('calls NumPy out of Python', () => {
    const s = screen();
    const index = s.named('Python');
    s.hover(index);
    s.tap(s.where(index));
    expect(s.count('NumPy')).toBe(1);
    expect(s.fish.selected).toBe(index);
  });

  it('calls Node.js out of JavaScript, and nothing out of the rest', () => {
    const s = screen();
    const javascript = s.named('JavaScript');
    s.hover(javascript);
    s.tap(s.where(javascript));
    const picked = s.fish.placed[s.fish.selected!]!.name;
    expect(picked).toBe('JavaScript');
    expect(s.count('Node.js')).toBe(1);
  });

  it('does nothing in open water, or on the button', () => {
    const s = screen();
    const total = s.fish.placed.length;
    s.tap(OPEN_WATER);
    const at = s.where(s.named('Python'));
    s.send('pointerdown', at, { on: s.button });
    s.send('pointerup', at, { on: s.button, after: 80 });
    expect(s.fish.placed).toHaveLength(total);
  });

  it('is not a click if the press was a drag up to enter', () => {
    const s = screen();
    const index = s.named('Python');
    const at = s.where(index);
    s.hover(index);
    s.send('pointerdown', at);
    s.send('pointermove', { x: at.x, y: at.y - 40 }, { after: 50 });
    s.send('pointerup', { x: at.x, y: at.y - 40 }, { after: 50 });
    expect(s.count('NumPy')).toBe(0);
    expect(s.fish.selected).toBeNull();
  });

  it('is not a click if the press was held a long time, or cancelled', () => {
    const s = screen();
    const at = s.where(s.named('Python'));
    s.send('pointerdown', at);
    s.send('pointerup', at, { after: TAP_TIME + 100 });
    s.send('pointerdown', at);
    s.send('pointercancel', at);
    s.send('pointerup', at, { after: 50 });
    expect(s.count('NumPy')).toBe(0);
  });

  it('on a tablet, a tap shows the name for a few seconds, then lets go', () => {
    const s = screen();
    const index = s.named('Python');
    s.tap(s.where(index), 'touch');
    s.send('pointerleave', OPEN_WATER, { pointerType: 'touch' }); // the finger lifting
    s.to(13);
    expect(s.fish.selected).toBe(index);
    expect(s.label.textContent).toBe('Python');
    expect(s.count('NumPy')).toBe(1);
    s.to(12 + TAP_SHOW + 1);
    expect(s.fish.selected).toBeNull();
    expect(s.label.hidden).toBe(true);
  });

  it('does not treat a finger moving across as pointing', () => {
    const s = screen();
    s.send('pointermove', s.where(s.named('Python')), { pointerType: 'touch' });
    expect(s.fish.selected).toBeNull();
  });
});

describe('a quick mouse', () => {
  it('sends the swimmers near it darting away', () => {
    const s = screen();
    const index = s.named('Python');
    const at = s.where(index);
    s.send('pointermove', { x: at.x - 120, y: at.y });
    s.send('pointermove', { x: at.x - 10, y: at.y }, { after: 30 });
    const python = s.fish.swim.swimmers[index]!;
    expect(python.startled).toBeGreaterThan(0);
    expect(python.startleX).toBeGreaterThan(0.9); // away from a mouse on its left
    expect(s.fish.selected).toBeNull();
    const far = s.fish.swim.swimmers.filter((f) => f.letter === 0);
    expect(far.every((f) => f.startled === 0)).toBe(true);
  });

  it('leaves them be when it moves slowly', () => {
    const s = screen();
    const at = s.where(s.named('Python'));
    s.send('pointermove', { x: at.x - 60, y: at.y });
    s.send('pointermove', at, { after: 150 });
    expect(s.fish.swim.swimmers.every((f) => f.startled === 0)).toBe(true);
    expect(s.fish.selected).not.toBeNull();
  });
});

describe('dispose', () => {
  it('stops listening and puts the name away', () => {
    const s = screen();
    const index = s.named('Python');
    s.hover(index);
    s.to(12.5);
    s.interaction.dispose();
    expect(s.label.hidden).toBe(true);
    expect(s.target.hasAttribute('data-pick')).toBe(false);
    s.tap(s.where(index));
    expect(s.count('NumPy')).toBe(0);
  });
});
