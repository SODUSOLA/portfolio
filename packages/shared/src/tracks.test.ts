import { describe, expect, it } from 'vitest';
import type { Project } from './content.js';
import { filterByTrack, matchesTrack, projectsForTrack, sortProjectsForTrack } from './tracks.js';

const item = (name: string, tracks?: ('backend' | 'data')[]) => ({ name, tracks });

describe('matchesTrack', () => {
  it('matches everything when no track is selected', () => {
    expect(matchesTrack(item('b', ['backend']))).toBe(true);
  });

  it('matches tagged items only for their own tracks, and untagged items always', () => {
    expect(matchesTrack(item('b', ['backend']), 'backend')).toBe(true);
    expect(matchesTrack(item('b', ['backend']), 'data')).toBe(false);
    expect(matchesTrack(item('both', ['backend', 'data']), 'data')).toBe(true);
    expect(matchesTrack(item('none'), 'data')).toBe(true);
  });
});

describe('filterByTrack', () => {
  const items = [
    item('b', ['backend']),
    item('d', ['data']),
    item('both', ['backend', 'data']),
    item('none'),
  ];

  it('returns everything when no track is selected', () => {
    expect(filterByTrack(items)).toHaveLength(4);
  });

  it('keeps tagged matches plus all untagged items', () => {
    expect(filterByTrack(items, 'backend').map((i) => i.name)).toEqual(['b', 'both', 'none']);
    expect(filterByTrack(items, 'data').map((i) => i.name)).toEqual(['d', 'both', 'none']);
  });
});

const project = (slug: string, extra: Partial<Project> = {}) =>
  ({ slug, tracks: ['backend', 'data'], ...extra }) as Project;

describe('sortProjectsForTrack / projectsForTrack', () => {
  const projects = [
    project('plain'),
    project('f2', { featured: true, featuredOrder: { backend: 2, data: 1 } }),
    project('f1', { featured: true, featuredOrder: { backend: 1, data: 2 } }),
    project('f-unordered', { featured: true }),
  ];

  it('puts featured first, ordered per track; unordered featured after; the rest keep file order', () => {
    expect(sortProjectsForTrack(projects, 'backend').map((p) => p.slug)).toEqual([
      'f1',
      'f2',
      'f-unordered',
      'plain',
    ]);
    expect(sortProjectsForTrack(projects, 'data').map((p) => p.slug)).toEqual([
      'f2',
      'f1',
      'f-unordered',
      'plain',
    ]);
  });

  it('projectsForTrack leaves the order alone with no track, and does not mutate its input', () => {
    const before = projects.map((p) => p.slug);
    expect(projectsForTrack(projects).map((p) => p.slug)).toEqual(before);
    projectsForTrack(projects, 'data');
    expect(projects.map((p) => p.slug)).toEqual(before);
  });
});
