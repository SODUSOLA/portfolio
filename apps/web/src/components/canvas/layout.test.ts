import type { Project } from '@portfolio/shared';
import { describe, expect, it } from 'vitest';
import { backendProject, dataProject } from '@/test/fixtures';
import { buildBoard, currentCluster, currentRects, rectsOverlap, unionRects } from './layout';

const project = (slug: string, tracks: Project['tracks']): Project => ({
  ...backendProject,
  slug,
  tracks,
});

const many = (n: number, track: 'backend' | 'data') =>
  Array.from({ length: n }, (_, i) => project(`${track}-${i}`, [track]));

describe('buildBoard', () => {
  it('puts every project on the board exactly once, with one node per fixed frame', () => {
    const board = buildBoard({ projects: [...many(5, 'backend'), ...many(4, 'data')] });
    const ids = board.nodes.map((node) => node.id);
    expect(new Set(ids).size).toBe(ids.length);
    expect(ids.filter((id) => id.startsWith('project-'))).toHaveLength(9);
    for (const id of [
      'hero',
      'experience',
      'skills',
      'recognition',
      'blog',
      'guestbook',
      'contact',
      'kitchen',
    ]) {
      expect(ids).toContain(id);
    }
  });

  it('never overlaps two nodes (with the real project counts)', () => {
    const { nodes, rects } = buildBoard({ projects: [...many(5, 'backend'), ...many(4, 'data')] });
    for (const a of nodes) {
      for (const b of nodes) {
        if (a.id < b.id)
          expect(rectsOverlap(rects[a.id]!, rects[b.id]!), `${a.id} / ${b.id}`).toBe(false);
      }
    }
  });

  it('puts backend projects north of the hero and data projects south of it', () => {
    const board = buildBoard({ projects: [backendProject, dataProject] });
    const hero = board.rects.hero!;
    expect(board.rects[`project-${backendProject.slug}`]!.y).toBeLessThan(hero.y);
    expect(board.rects[`project-${dataProject.slug}`]!.y).toBeGreaterThan(hero.y + hero.height);
  });

  it('puts a project tagged for both tracks in the row of its first track, once', () => {
    const both = project('both', ['data', 'backend']);
    const board = buildBoard({ projects: [both] });
    expect(board.nodes.filter((n) => n.id === 'project-both')).toHaveLength(1);
    expect(board.clusters.data).toBeDefined();
    expect(board.clusters.backend).toBeUndefined();
  });

  it('centres each row and sizes its cluster rectangle to contain its frames', () => {
    const board = buildBoard({ projects: many(3, 'backend') });
    const cluster = board.clusters.backend!;
    expect(cluster.x + cluster.width / 2).toBeCloseTo(0);
    for (const node of board.nodes.filter((n) => n.id.startsWith('project-'))) {
      const rect = board.rects[node.id]!;
      expect(unionRects([cluster, rect])).toEqual(cluster);
    }
  });

  it('skips the label node and arrows for a track with no projects', () => {
    const board = buildBoard({ projects: [backendProject] });
    expect(board.nodes.some((n) => n.id === 'cluster-data')).toBe(false);
    expect(board.edges.some((e) => e.target === 'cluster-data')).toBe(false);
  });

  it('only has arrows between nodes that exist, and tags project arrows with their track', () => {
    const board = buildBoard({ projects: [backendProject, dataProject] });
    const ids = new Set(board.nodes.map((n) => n.id));
    for (const edge of board.edges) {
      expect(ids.has(edge.source)).toBe(true);
      expect(ids.has(edge.target)).toBe(true);
    }
    const toProject = board.edges.find((e) => e.target === `project-${dataProject.slug}`);
    expect(toProject?.data?.track).toBe('data');
  });

  it('has a home view that contains the hero', () => {
    const board = buildBoard({ projects: [] });
    expect(unionRects([board.home, board.rects.hero!])).toEqual(board.home);
  });
});

describe('dragging frames around', () => {
  it('leaves every node draggable (and none selectable)', () => {
    const board = buildBoard({ projects: [backendProject, dataProject] });
    for (const node of board.nodes) {
      expect(node.draggable).not.toBe(false);
      expect(node.selectable).toBe(false);
    }
  });

  it('reports a dragged frame at its new position, with its size unchanged', () => {
    const board = buildBoard({ projects: [backendProject] });
    const moved = board.nodes.map((n) =>
      n.id === 'skills' ? { ...n, position: { x: 123, y: -456 } } : n,
    );
    const rects = currentRects(moved, board.rects);
    expect(rects.skills).toEqual({
      x: 123,
      y: -456,
      width: board.rects.skills!.width,
      height: board.rects.skills!.height,
    });
    expect(rects.hero).toEqual(board.rects.hero);
  });

  it('follows a project row to wherever its frames were dragged', () => {
    const board = buildBoard({ projects: many(2, 'backend') });
    // Untouched: the row is exactly the rectangle the layout computed.
    expect(currentCluster('backend', board.nodes, board.rects)).toEqual(board.clusters.backend);

    const moved = board.nodes.map((n) =>
      n.id === 'project-backend-0' ? { ...n, position: { x: 3000, y: 3000 } } : n,
    );
    const row = currentCluster('backend', moved, currentRects(moved, board.rects))!;
    expect(row.x + row.width).toBeGreaterThan(3000);
    expect(currentCluster('data', moved, board.rects)).toBeUndefined();
  });
});
