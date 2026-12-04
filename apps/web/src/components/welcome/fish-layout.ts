import type { SkillCategory } from '@portfolio/shared';

/**
 * Which skills swim in the welcome screen's aquarium, and where (Amendment 4).
 *
 * Plain data and maths, no React, so it is easy to test. Nothing here is random: the server and
 * the browser must draw the same fish or React would complain about a mismatch.
 */

/**
 * The languages and tools to show, in the order they are offered. Each is only used if it really
 * is in the skills content (`content/skills.json`), so a fish can never claim a skill the
 * portfolio does not list. Edit this list to change who swims.
 */
export const FISH_PICKS = [
  'Python',
  'TypeScript',
  'JavaScript',
  'Java',
  'SQL',
  'Bash',
  'R',
  'Node.js',
  'PostgreSQL',
  'Redis',
  'Docker',
  'Linux',
  'Pandas',
  'React',
] as const;

/** The five pastel fish colours (the `--fish-*` tokens in globals.css). */
export const FISH_COLOURS = ['yellow', 'pink', 'mint', 'sky', 'lilac'] as const;
export type FishColour = (typeof FISH_COLOURS)[number];

export interface FishSpec {
  /** The language or tool, written on the fish. */
  label: string;
  colour: FishColour;
  /** Where its row sits, as a percentage of the screen height. */
  top: number;
  /** Where it rests when motion is switched off, as a percentage of the screen width. */
  left: number;
  /** Width in rem. */
  size: number;
  /** Seconds for one trip across the screen. */
  duration: number;
  /** Negative, so every fish is already part-way across when the page opens. */
  delay: number;
  /** Swims right to left (drawn mirrored). */
  flip: boolean;
}

/** The picks that appear in the skills content, in `FISH_PICKS` order. */
export function pickFish(skills: SkillCategory[]): string[] {
  const known = new Set(skills.flatMap((category) => category.skills));
  return FISH_PICKS.filter((name) => known.has(name));
}

// The name and tagline sit in the middle of the screen, so fish swim only in a band above and a
// band below it. They never cross the text, which keeps the text readable at every moment.
const TOP_BAND = { from: 3, to: 16 } as const;
const BOTTOM_BAND = { from: 69, to: 84 } as const;
/** 0.618...: stepping by this spreads positions evenly however many fish there are. */
const GOLDEN = 0.6180339887;

export function layoutFish(labels: string[]): FishSpec[] {
  const perBand = Math.ceil(labels.length / 2);
  return labels.map((label, index) => {
    const band = index % 2 === 0 ? TOP_BAND : BOTTOM_BAND;
    // Neighbouring fish get rows well apart (stepping by 3 of the rows in the band).
    const row = (Math.floor(index / 2) * 3) % perBand;
    const duration = 26 + ((index * 7) % 19);
    // How far across the screen it is when the page opens (0 to 1), evenly spread.
    const progress = (index * GOLDEN) % 1;
    const flip = index % 3 === 1; // swims right
    return {
      label,
      colour: FISH_COLOURS[index % FISH_COLOURS.length]!,
      top: band.from + ((row + 0.5) / perBand) * (band.to - band.from),
      // A fish that swims left has travelled `progress` of the way from the right edge.
      left: 4 + (flip ? progress : 1 - progress) * 74,
      size: 8 + ((index * 5) % 4) * 0.9,
      duration,
      delay: -progress * duration,
      flip,
    };
  });
}
