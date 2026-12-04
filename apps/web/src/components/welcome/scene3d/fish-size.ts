import type { Outline } from './containment';
import { WALL } from './water';

/**
 * How big a fish is and how much room it needs, shared by where fish are placed (`fish.ts`) and
 * how they swim (`swim.ts`), so the two can never disagree about what "fits".
 */

/**
 * How wide a school fish's logo is, in scene units (the letters are about 7 tall and their strokes
 * about 1.1 wide). Heroes are bigger.
 */
export const BASE_LENGTH = 0.62;
/** The logo is square: half of it is above its middle and half below. */
export const HALF_HEIGHT = 0.5;
/** How far the tips of the tail trail behind the middle of the logo, in logo widths. */
export const TAIL_REACH = 0.86;
/**
 * A swimmer is its logo plus its tail, so its true middle is behind the middle of the logo. It is
 * drawn with the logo this far forward, which puts the nose and the tail tips equally far from
 * the point the simulation moves.
 */
export const BODY_SHIFT = (TAIL_REACH - HALF_HEIGHT) / 2;
/** Half of the whole swimmer, nose to tail tips, in logo widths. */
export const BODY_HALF = (TAIL_REACH + HALF_HEIGHT) / 2;
/** Spare room all round a fish, over and above its own size and the glass wall. */
export const MARGIN = 0.04;
/** How far a fish may be from the middle of the tank, front to back. */
export const FISH_Z_RANGE = 0.2;

export const lengthFor = (size: number) => BASE_LENGTH * size;
export const halfHeightFor = (size: number) => HALF_HEIGHT * lengthFor(size);

/**
 * How far from the glass outline the middle of a swimmer must stay: enough for half the glass
 * wall, half its height and a margin, and never so little that its nose or its tail would reach
 * outside the letter.
 */
export function roomFor(size: number): number {
  return Math.max(WALL * 0.5 + halfHeightFor(size) + MARGIN, lengthFor(size) * BODY_HALF);
}

/** What placement and swimming need to know about one tank. */
export interface PlacementLetter {
  /** The letter's flat outline, centred on the letter's middle. */
  outline: Outline;
  /** The bottom of the water. */
  minY: number;
  /** The highest the waterline ever gets. */
  top: number;
}
