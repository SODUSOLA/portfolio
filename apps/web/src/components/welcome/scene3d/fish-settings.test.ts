import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import type { SkillCategory } from '@portfolio/shared';
import { describe, expect, it } from 'vitest';
import { FISH_PICKS } from '../fish-layout';
import { FISH_SETTINGS, SCHOOL_COUNT, SPAWN_LIMIT, countFor, planFish } from './fish-settings';
import { LOGO_STYLES } from './logos';

/** The portfolio's real skills content, so these checks cannot drift from it. */
const skills = JSON.parse(
  readFileSync(join(__dirname, '../../../../../api/src/content/skills.json'), 'utf8'),
) as SkillCategory[];
const known = new Set(skills.flatMap((category) => category.skills));

describe('FISH_SETTINGS', () => {
  it('only names skills the portfolio really lists', () => {
    for (const name of Object.keys(FISH_SETTINGS)) expect(known.has(name)).toBe(true);
  });

  it('has a setting for every pick, so no 2D fish lacks a 3D one', () => {
    for (const name of FISH_PICKS) expect(FISH_SETTINGS[name]).toBeDefined();
  });

  it('makes Python the only hero', () => {
    const heroes = Object.entries(FISH_SETTINGS).filter(([, s]) => s.type === 'hero');
    expect(heroes.map(([name]) => name)).toEqual(['Python']);
    expect(FISH_SETTINGS.Python!.size).toBeGreaterThan(1);
  });

  it('has only the two pairs Daniel approved: Python calls out NumPy, JavaScript Node.js', () => {
    const pairs = Object.entries(FISH_SETTINGS)
      .filter(([, s]) => s.spawns)
      .map(([name, s]) => [name, s.spawns]);
    expect(pairs).toEqual([
      ['Python', 'NumPy'],
      ['JavaScript', 'Node.js'],
    ]);
    expect(SPAWN_LIMIT).toBe(3);
  });

  it('gives every school the same number of fish, so no skill looks "bigger" than another', () => {
    const schools = Object.values(FISH_SETTINGS).filter(
      (s) => s.type === 'school' && s.swims !== false,
    );
    expect(schools.length).toBeGreaterThan(5);
    expect(new Set(schools.map((s) => s.count))).toEqual(new Set([SCHOOL_COUNT]));
    expect(new Set(schools.map((s) => s.size))).toEqual(new Set([1]));
  });

  it('keeps Node.js and NumPy out of the tanks until something spawns them', () => {
    expect(FISH_SETTINGS['Node.js']!.swims).toBe(false);
    expect(FISH_SETTINGS.NumPy!.swims).toBe(false);
  });

  it('has no rare fish yet (certifications are not decided)', () => {
    expect(Object.values(FISH_SETTINGS).some((s) => s.type === 'rare')).toBe(false);
  });
});

describe('planFish', () => {
  it('lists the swimming picks in order', () => {
    const plan = planFish(skills);
    expect(plan.map((kind) => kind.name)).toEqual(
      FISH_PICKS.filter((name) => FISH_SETTINGS[name]!.swims !== false),
    );
  });

  it('gives a spawning fish its child, but only if the portfolio lists that skill too', () => {
    const childOf = (list: SkillCategory[], name: string) =>
      planFish(list).find((kind) => kind.name === name)?.child?.name;
    expect(childOf(skills, 'Python')).toBe('NumPy');
    expect(childOf(skills, 'JavaScript')).toBe('Node.js');
    expect(childOf(skills, 'Docker')).toBeUndefined();
    const without = skills.map((category) => ({
      ...category,
      skills: category.skills.filter((name) => name !== 'NumPy'),
    }));
    expect(childOf(without, 'Python')).toBeUndefined();
  });

  it('leaves out the spawn-only fish', () => {
    const names = planFish(skills).map((kind) => kind.name);
    expect(names).not.toContain('Node.js');
    expect(names).not.toContain('NumPy');
  });

  it('never invents a fish for a skill the portfolio does not list', () => {
    const without = skills.map((category) => ({
      ...category,
      skills: category.skills.filter((name) => name !== 'Docker'),
    }));
    expect(planFish(without).map((kind) => kind.name)).not.toContain('Docker');
    expect(planFish([])).toEqual([]);
  });

  it('has a face drawn for every swimmer, including the ones that only appear later', () => {
    for (const name of Object.keys(FISH_SETTINGS)) expect(LOGO_STYLES[name], name).toBeDefined();
  });
});

describe('countFor', () => {
  it('puts three of each school on a desktop', () => {
    expect(SCHOOL_COUNT).toBe(3);
  });

  it('gives tablets about 60% of the fish, but never fewer than one of a kind', () => {
    const school = FISH_SETTINGS.TypeScript!;
    expect(countFor(school, 'high')).toBe(SCHOOL_COUNT);
    expect(countFor(school, 'low')).toBe(2);
    expect(countFor(FISH_SETTINGS.Python!, 'low')).toBe(1);
  });

  it('gives a spawn-only fish none', () => {
    expect(countFor(FISH_SETTINGS['Node.js']!, 'high')).toBe(0);
    expect(countFor(FISH_SETTINGS['Node.js']!, 'low')).toBe(0);
  });
});
