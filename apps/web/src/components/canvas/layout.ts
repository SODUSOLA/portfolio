import type { Track } from '@portfolio/shared';
import { trackSchema } from '@portfolio/shared';
import { MarkerType, type Edge, type Node } from '@xyflow/react';
import type { SiteData } from '@/lib/api';

/**
 * Where everything sits on the desktop canvas (spec §4 "Desktop canvas view").
 *
 * This file is plain data and maths, no React, so it is easy to test. The layout is FIXED: it never
 * depends on the visitor's track. Choosing a track only dims frames and moves the camera
 * (Amendment 1 §E), so the board never jumps around under the visitor.
 *
 * Units are "flow units": pixels at zoom 1. The centre node is at the origin and the board is a
 * mind map around it:
 *
 *                 [ backend projects row ]            <- north
 *                         (backend)
 *   [skills] [experience] [ HERO ] [recognition] [blog]    [guestbook]
 *   [kitchen]
 *                         (data)       [contact]
 *                 [  data projects row   ]            <- south
 *
 * Frames have FIXED sizes (tuned to the current content), so frames never overlap and the camera
 * can fly to a frame before it has been measured. If the content grows a lot, raise the size here.
 */

export interface Rect {
  x: number;
  y: number;
  width: number;
  height: number;
}

export type BoardKind =
  | 'hero'
  | 'cluster'
  | 'project'
  | 'experience'
  | 'skills'
  | 'recognition'
  | 'blog'
  | 'guestbook'
  | 'contact'
  | 'kitchen';

/**
 * What each React Flow node carries. Nodes only hold a reference (a slug or a track); the node
 * components read the real content from the site data context, so the nodes array never needs to
 * change when the visitor picks a track.
 */
export type BoardData =
  | { kind: 'hero' }
  | { kind: 'cluster'; track: Track; count: number }
  | { kind: 'project'; slug: string; track: Track }
  | { kind: 'experience' }
  | { kind: 'skills' }
  | { kind: 'recognition' }
  | { kind: 'blog' }
  | { kind: 'guestbook' }
  | { kind: 'contact' }
  | { kind: 'kitchen' };

export type BoardNode = Node<BoardData, BoardKind>;

/** Edges that lead to a track's projects carry the track so the board can dim them with it. */
export type BoardEdge = Edge<{ track?: Track }>;

export interface Board {
  nodes: BoardNode[];
  edges: BoardEdge[];
  /** Bounds of every node, by node id (the camera flies to these). */
  rects: Record<string, Rect>;
  /** The opening view: the centre node and the first stretch of each spoke. */
  home: Rect;
  /** Bounds of each track's row of project frames (undefined when that track has no project). */
  clusters: Partial<Record<Track, Rect>>;
}

// ---------- sizes and positions ----------

export const SIZES = {
  hero: { width: 600, height: 480 },
  cluster: { width: 300, height: 84 },
  project: { width: 520, height: 890 },
  experience: { width: 1200, height: 1240 },
  skills: { width: 900, height: 760 },
  recognition: { width: 1200, height: 1000 },
  blog: { width: 620, height: 640 },
  contact: { width: 620, height: 440 },
  guestbook: { width: 900, height: 1500 },
  // Tall enough for the order ticket with the spam-check box (production only) and its errors.
  kitchen: { width: 1400, height: 1480 },
} as const;

const PROJECT_GAP = 40;
/** Distance from the centre to the near edge of a project row (north: negative, south: positive). */
const ROW_OFFSET = 950;
/** Distance from the centre to the near edge of the "Backend / Data projects" label node. */
const CLUSTER_OFFSET = 516;

/** Top-left corners of the fixed frames. */
const ORIGINS = {
  experience: { x: -1700, y: -620 },
  skills: { x: -2800, y: -380 },
  recognition: { x: 500, y: -500 },
  blog: { x: 1900, y: -640 },
  contact: { x: 1900, y: 60 },
  guestbook: { x: 2720, y: -500 },
  // Under Skills and Experience (which ends at y = 620), and clear of the data project row, whose
  // left edge is at x = -1100 with today's four data projects.
  kitchen: { x: -2800, y: 700 },
} as const;

// A little extra room above the centre: the toolbar floats over the top of the screen.
const HOME: Rect = { x: -760, y: -740, width: 1520, height: 1380 };

// ---------- helpers ----------

function centeredRect(width: number, height: number, cx = 0, cy = 0): Rect {
  return { x: cx - width / 2, y: cy - height / 2, width, height };
}

/** Smallest rectangle containing all of `rects`. */
export function unionRects(rects: Rect[]): Rect {
  const minX = Math.min(...rects.map((r) => r.x));
  const minY = Math.min(...rects.map((r) => r.y));
  const maxX = Math.max(...rects.map((r) => r.x + r.width));
  const maxY = Math.max(...rects.map((r) => r.y + r.height));
  return { x: minX, y: minY, width: maxX - minX, height: maxY - minY };
}

export function rectsOverlap(a: Rect, b: Rect): boolean {
  return a.x < b.x + b.width && b.x < a.x + a.width && a.y < b.y + b.height && b.y < a.y + a.height;
}

type Side = 't' | 'r' | 'b' | 'l';

function arrow(
  source: string,
  sourceSide: Side,
  target: string,
  targetSide: Side,
  track?: Track,
): BoardEdge {
  return {
    id: `${source}->${target}`,
    source,
    target,
    sourceHandle: sourceSide,
    targetHandle: targetSide,
    // Arrows are decoration: hide them from assistive tech (otherwise a screen reader announces
    // "Edge from hero to ..." for every one).
    domAttributes: { 'aria-hidden': true },
    markerEnd: { type: MarkerType.ArrowClosed, width: 18, height: 18, color: 'var(--cv-edge)' },
    data: track ? { track } : {},
  };
}

// ---------- the board ----------

export function buildBoard(data: Pick<SiteData, 'projects'>): Board {
  const nodes: BoardNode[] = [];
  const edges: BoardEdge[] = [];
  const rects: Record<string, Rect> = {};
  const clusters: Partial<Record<Track, Rect>> = {};

  const place = (id: string, rect: Rect, node: Pick<BoardNode, 'type' | 'data'>) => {
    rects[id] = rect;
    nodes.push({
      id,
      position: { x: rect.x, y: rect.y },
      // Explicit size: the camera can fly to a node before React Flow has measured it.
      width: rect.width,
      height: rect.height,
      // Visitors can drag frames around to play with the board (CanvasView resets them on reload).
      selectable: false,
      ...node,
    });
  };

  // Centre node.
  place('hero', centeredRect(SIZES.hero.width, SIZES.hero.height), {
    type: 'hero',
    data: { kind: 'hero' },
  });

  // Project rows: one per track, in the order the tracks are declared (backend north, data south).
  // A project sits in the row of its FIRST track, so a project tagged for both appears once.
  trackSchema.options.forEach((track, trackIndex) => {
    const projects = data.projects.filter((project) => project.tracks[0] === track);
    if (projects.length === 0) return;

    const north = trackIndex === 0;
    const { width, height } = SIZES.project;
    const rowWidth = projects.length * width + (projects.length - 1) * PROJECT_GAP;
    const rowTop = north ? -ROW_OFFSET - height : ROW_OFFSET;
    const clusterId = `cluster-${track}`;

    const clusterTop = north ? -CLUSTER_OFFSET - SIZES.cluster.height : CLUSTER_OFFSET;
    place(
      clusterId,
      { x: -SIZES.cluster.width / 2, y: clusterTop, ...SIZES.cluster },
      {
        type: 'cluster',
        data: { kind: 'cluster', track, count: projects.length },
      },
    );
    edges.push(arrow('hero', north ? 't' : 'b', clusterId, north ? 'b' : 't'));

    const frameRects = projects.map((project, index) => {
      const rect: Rect = {
        x: -rowWidth / 2 + index * (width + PROJECT_GAP),
        y: rowTop,
        width,
        height,
      };
      const id = `project-${project.slug}`;
      place(id, rect, {
        type: 'project',
        data: { kind: 'project', slug: project.slug, track },
      });
      edges.push(arrow(clusterId, north ? 't' : 'b', id, north ? 'b' : 't', track));
      return rect;
    });
    clusters[track] = unionRects([...frameRects, rects[clusterId]!]);
  });

  // The fixed side frames.
  const frame = (kind: keyof typeof ORIGINS) =>
    place(kind, { ...ORIGINS[kind], ...SIZES[kind] }, { type: kind, data: { kind } });
  frame('experience');
  frame('skills');
  frame('recognition');
  frame('blog');
  frame('contact');
  frame('guestbook');
  frame('kitchen');

  edges.push(
    arrow('hero', 'l', 'experience', 'r'),
    arrow('experience', 'l', 'skills', 'r'),
    arrow('skills', 'b', 'kitchen', 't'),
    arrow('hero', 'r', 'recognition', 'l'),
    arrow('recognition', 'r', 'blog', 'l'),
    arrow('recognition', 'r', 'contact', 'l'),
    arrow('blog', 'r', 'guestbook', 'l'),
    arrow('contact', 'r', 'guestbook', 'l'),
  );

  return { nodes, edges, rects, home: HOME, clusters };
}

// ---------- after the visitor has dragged things around ----------

/** Where every node is NOW: its dragged position plus its fixed size. */
export function currentRects(nodes: BoardNode[], base: Record<string, Rect>): Record<string, Rect> {
  const rects: Record<string, Rect> = {};
  for (const node of nodes) {
    const size = base[node.id];
    if (size) {
      rects[node.id] = {
        x: node.position.x,
        y: node.position.y,
        width: size.width,
        height: size.height,
      };
    }
  }
  return rects;
}

/** Bounds of a track's row (its label and project frames) wherever the visitor left them. */
export function currentCluster(
  track: Track,
  nodes: BoardNode[],
  rects: Record<string, Rect>,
): Rect | undefined {
  const members = nodes
    .filter((node) => 'track' in node.data && node.data.track === track)
    .map((node) => rects[node.id])
    .filter((rect): rect is Rect => rect !== undefined);
  return members.length > 0 ? unionRects(members) : undefined;
}
