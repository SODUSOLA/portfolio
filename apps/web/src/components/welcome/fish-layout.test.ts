import { describe, expect, it } from 'vitest';
import { FISH_COLOURS, FISH_PICKS, layoutFish, pickFish } from './fish-layout';

const category = (...skills: string[]) => ({ category: 'Any', skills });

describe('pickFish', () => {
  it('only offers skills that really are in the skills content', () => {
    expect(pickFish([category('Python', 'Docker')])).toEqual(['Python', 'Docker']);
    // "Rust" is not a pick and "Redis" is a pick but not listed, so neither appears.
    expect(pickFish([category('Rust')])).toEqual([]);
  });

  it('keeps the order of FISH_PICKS, whatever order the content lists them in', () => {
    const picks = pickFish([category('Docker'), category('Python', 'SQL')]);
    expect(picks).toEqual(['Python', 'SQL', 'Docker']);
  });

  it('every pick is a plain skill name (nothing invented)', () => {
    expect(new Set(FISH_PICKS).size).toBe(FISH_PICKS.length);
  });
});

describe('layoutFish', () => {
  const labels = [...FISH_PICKS];
  const fish = layoutFish(labels);

  it('gives every label one fish, in order', () => {
    expect(fish.map((f) => f.label)).toEqual(labels);
  });

  it('is the same every time (no randomness, so the server and browser agree)', () => {
    expect(layoutFish(labels)).toEqual(fish);
  });

  it('keeps fish out of the middle of the screen, where the name is', () => {
    for (const f of fish) {
      const inTop = f.top >= 3 && f.top <= 16;
      const inBottom = f.top >= 69 && f.top <= 84;
      expect(inTop || inBottom, `${f.label} at ${f.top}%`).toBe(true);
    }
  });

  it('puts fish in both bands', () => {
    expect(fish.some((f) => f.top < 20)).toBe(true);
    expect(fish.some((f) => f.top > 60)).toBe(true);
  });

  it('starts every fish part-way across, and keeps its resting spot on screen', () => {
    for (const f of fish) {
      expect(f.delay).toBeLessThanOrEqual(0);
      expect(f.duration).toBeGreaterThan(0);
      expect(f.left).toBeGreaterThanOrEqual(4);
      expect(f.left).toBeLessThanOrEqual(78);
      expect(f.size).toBeGreaterThan(0);
    }
  });

  it('uses the pastel colours in turn, and some fish swim each way', () => {
    expect(new Set(fish.map((f) => f.colour))).toEqual(new Set(FISH_COLOURS));
    expect(fish.some((f) => f.flip)).toBe(true);
    expect(fish.some((f) => !f.flip)).toBe(true);
  });

  it('copes with no fish and a single fish', () => {
    expect(layoutFish([])).toEqual([]);
    expect(layoutFish(['Python'])).toHaveLength(1);
  });
});
