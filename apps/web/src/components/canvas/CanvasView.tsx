'use client';

// React Flow's own stylesheet. It is imported HERE, in the lazily loaded chunk, so mobile never
// downloads it either. Our palette overrides are in globals.css under `.canvas-theme`.
import '@xyflow/react/dist/style.css';

import {
  Background,
  BackgroundVariant,
  ConnectionMode,
  Controls,
  MiniMap,
  ReactFlow,
  ReactFlowProvider,
  useNodesState,
  useReactFlow,
  type NodeMouseHandler,
  type OnNodeDrag,
  type Viewport,
} from '@xyflow/react';
import { useCallback, useMemo, useReducer, useRef, useState, type FocusEvent } from 'react';
import type { Track } from '@portfolio/shared';
import { useSiteData } from '@/components/SiteDataProvider';
import { useTrack, type TrackChoice } from '@/components/track';
import { useMediaQuery } from '@/lib/use-media-query';
import { browserReducer, linkForBrowser } from './browser';
import {
  buildBoard,
  currentCluster,
  currentRects,
  unionRects,
  type Board,
  type BoardNode,
  type Rect,
} from './layout';
import { MiniBrowser } from './MiniBrowser';
import { nodeTypes } from './nodes';
import { Toolbar } from './Toolbar';

/** How long the camera takes to fly to a frame. 0 for visitors who asked for less motion. */
const FLY_MS = 900;
/** Breathing room around whatever the camera flies to. (A bare number would mean pixels.) */
const FLY_PADDING = '8%';
/** The home rectangle already has empty space built in, so it needs almost none. */
const HOME_PADDING = '2%';
/** A click that moved more than this many pixels was a pan, not a click on a frame. */
const CLICK_SLOP_PX = 6;
/** Pointer movement (px) before a press becomes a drag of the frame, so a shaky click still zooms. */
const DRAG_THRESHOLD_PX = 5;

/**
 * Is this something the visitor operates (a link, a form field, a button other than a frame's
 * "Zoom to" title)? Clicks on those must not toggle the camera.
 */
function isInteractive(target: HTMLElement): boolean {
  if (target.closest('a, input, textarea, select, label, [data-no-zoom]')) return true;
  const button = target.closest('button');
  return button !== null && !button.getAttribute('aria-label')?.startsWith('Zoom to ');
}

const MINIMAP_COLORS: Record<string, string> = {
  hero: 'var(--cv-accent)',
  cluster: 'var(--cv-accent)',
  project: 'var(--cv-note-sky)',
  experience: 'var(--cv-note-mint)',
  skills: 'var(--cv-note-lilac)',
  recognition: 'var(--cv-note-pink)',
  blog: 'var(--cv-note-yellow)',
  guestbook: 'var(--cv-note-pink)',
  contact: 'var(--cv-note-mint)',
};

function Board({ board }: { board: Board }) {
  const { track, choice, setChoice } = useTrack();
  const flow = useReactFlow();
  const reducedMotion = useMediaQuery('(prefers-reduced-motion: reduce)');
  const duration = reducedMotion ? 0 : FLY_MS;

  // The frames' positions live in state so visitors can drag them around. This is deliberately
  // NOT saved anywhere: a reload, or coming back later, starts from the original layout again.
  const [nodes, setNodes, onNodesChange] = useNodesState<BoardNode>(board.nodes);
  // Where every frame is right now (the camera flies to these, not to the original spots).
  const rects = useMemo(() => currentRects(nodes, board.rects), [nodes, board.rects]);
  // Each drag raises the frame above the others, so the one you moved last is on top.
  const topLayer = useRef(0);

  // Hidden until the first camera position is set, so there is no flash of the default viewport.
  const [ready, setReady] = useState(false);
  // The frame the camera is currently zoomed in on; clicking it again goes back to where the
  // camera was before (see `leaveFocus`).
  const [focusedId, setFocusedId] = useState<string | null>(null);
  // Where the camera was just before the visitor zoomed into their first frame. Moving from one
  // frame to another keeps this, so leaving focus always returns to the view they started from.
  const cameraBeforeFocus = useRef<Viewport | null>(null);

  /** Fly the camera to a rectangle. Does not touch focus: the helpers below decide that. */
  const flyTo = useCallback(
    (rect: Rect) => {
      void flow.fitBounds(rect, {
        padding: rect === board.home ? HOME_PADDING : FLY_PADDING,
        duration,
      });
    },
    [flow, duration, board.home],
  );

  /** Zoom into a frame, remembering the view we left (only the first time, not frame to frame). */
  const focusOn = useCallback(
    (rect: Rect, id: string) => {
      if (focusedId === null) cameraBeforeFocus.current = flow.getViewport();
      setFocusedId(id);
      flyTo(rect);
    },
    [flow, flyTo, focusedId],
  );

  /** Go to the home view and forget any remembered view (explicit navigation, not "undo"). */
  const goHome = useCallback(() => {
    cameraBeforeFocus.current = null;
    setFocusedId(null);
    flyTo(board.home);
  }, [board.home, flyTo]);

  /** Leave the focused frame: back to the view the visitor had before, or home if there is none. */
  const leaveFocus = useCallback(() => {
    const before = cameraBeforeFocus.current;
    if (!before) return goHome();
    cameraBeforeFocus.current = null;
    setFocusedId(null);
    void flow.setViewport(before, { duration });
  }, [duration, flow, goHome]);

  // Picking a track flies to that track's row of projects (or home for "All"). It is deliberate
  // navigation, so no "go back" view is kept. (Done here, in the click handler, rather than in an
  // effect, so a returning visitor still lands on the home view instead of mid-board.)
  const chooseTrack = useCallback(
    (value: TrackChoice) => {
      setChoice(value);
      const row = value !== 'all' && currentCluster(value, nodes, rects);
      if (!row) return goHome();
      cameraBeforeFocus.current = null;
      setFocusedId(null);
      flyTo(row);
    },
    [flyTo, goHome, nodes, rects, setChoice],
  );

  // Dim the arrows that lead to the other track's projects, together with those projects.
  const edges = useMemo(
    () =>
      board.edges.map((edge) => ({
        ...edge,
        className:
          track && edge.data?.track && edge.data.track !== track ? 'cv-edge-dim' : undefined,
      })),
    [board.edges, track],
  );

  // Pan drags also end in a "click" on whatever is under the pointer. Remember where the pointer
  // went down so a drag across a frame doesn't count as clicking it.
  const pointerDown = useRef<{ x: number; y: number } | null>(null);

  /** The rectangle the camera shows for a node (a cluster label shows its whole row). */
  const rectOfNode = useCallback(
    (id: string, kind?: string, track?: Track) =>
      kind === 'cluster' && track ? currentCluster(track, nodes, rects) : rects[id],
    [nodes, rects],
  );

  const onNodeClick = useCallback<NodeMouseHandler<BoardNode>>(
    (event, node) => {
      const start = pointerDown.current;
      if (start && Math.hypot(event.clientX - start.x, event.clientY - start.y) > CLICK_SLOP_PX) {
        return;
      }
      // Links, form fields and buttons inside a frame do their own thing: typing in the guestbook
      // must not zoom the camera in or out.
      if (isInteractive(event.target as HTMLElement)) return;

      const rect = rectOfNode(
        node.id,
        node.data.kind,
        node.data.kind === 'cluster' ? node.data.track : undefined,
      );
      if (!rect) return;
      if (focusedId === node.id) leaveFocus();
      else focusOn(rect, node.id);
    },
    [focusOn, focusedId, leaveFocus, rectOfNode],
  );

  // Tabbing to a frame's title flies the camera there, so keyboard users are never left looking at
  // an empty patch of board. (`:focus-visible` = keyboard focus; a mouse click zooms by itself.)
  const onFocus = useCallback(
    (event: FocusEvent<HTMLDivElement>) => {
      const target = event.target as HTMLElement;
      if (!target.matches(':focus-visible')) return;
      const id = target.closest('.react-flow__node')?.getAttribute('data-id');
      const node = nodes.find((n) => n.id === id);
      if (!node || node.id === focusedId) return;
      const rect = rectOfNode(
        node.id,
        node.data.kind,
        node.data.kind === 'cluster' ? node.data.track : undefined,
      );
      if (rect) focusOn(rect, node.id);
    },
    [nodes, focusOn, focusedId, rectOfNode],
  );

  // The farthest the visitor can pan: the whole board plus some empty space around it.
  const translateExtent = useMemo<[[number, number], [number, number]]>(() => {
    const all = unionRects(Object.values(board.rects));
    const pad = 700;
    return [
      [all.x - pad, all.y - pad],
      [all.x + all.width + pad, all.y + all.height + pad],
    ];
  }, [board.rects]);

  /** Raise the frame being dragged above the others. */
  const onNodeDragStart = useCallback<OnNodeDrag<BoardNode>>(
    (_event, node) => {
      topLayer.current += 1;
      const zIndex = topLayer.current;
      setNodes((current) => current.map((n) => (n.id === node.id ? { ...n, zIndex } : n)));
    },
    [setNodes],
  );

  /** Put every frame back where it started, and fly home. */
  const resetLayout = useCallback(() => {
    topLayer.current = 0;
    setNodes(board.nodes);
    goHome();
  }, [board.nodes, goHome, setNodes]);

  return (
    <div
      className="h-full w-full transition-opacity duration-300"
      style={{ opacity: ready ? 1 : 0 }}
      onPointerDownCapture={(event) => {
        pointerDown.current = { x: event.clientX, y: event.clientY };
      }}
      onFocus={onFocus}
      onKeyDown={(event) => {
        // Esc backs out of a focused frame to the earlier view; otherwise it goes home.
        if (event.key === 'Escape') {
          if (focusedId !== null) leaveFocus();
          else goHome();
        }
      }}
    >
      <ReactFlow
        nodes={nodes}
        onNodesChange={onNodesChange}
        edges={edges}
        nodeTypes={nodeTypes}
        forceColorMode="dark"
        // Frames can be dragged (grab the frame itself; the notes inside are fixed to it). Nothing
        // is selectable or connectable, and a frame can't be dragged off the board.
        nodesDraggable
        nodeDragThreshold={DRAG_THRESHOLD_PX}
        nodeExtent={translateExtent}
        onNodeDragStart={onNodeDragStart}
        nodesConnectable={false}
        elementsSelectable={false}
        // The frame titles are the focusable things, not every node wrapper.
        nodesFocusable={false}
        edgesFocusable={false}
        connectionMode={ConnectionMode.Loose}
        minZoom={0.08}
        maxZoom={2}
        translateExtent={translateExtent}
        zoomOnDoubleClick={false}
        attributionPosition="bottom-center"
        onNodeClick={onNodeClick}
        onInit={() => {
          // First camera position, instantly (no animation), then reveal the board.
          void flow.fitBounds(board.home, { padding: HOME_PADDING, duration: 0 });
          setReady(true);
        }}
      >
        <Background variant={BackgroundVariant.Dots} gap={32} size={2.5} color="var(--cv-dot)" />
        <Controls position="bottom-left" showInteractive={false} />
        {/* Lifted above the "Switch to simple view" button that sits in the bottom-right corner. */}
        <MiniMap
          position="bottom-right"
          style={{ marginBottom: 72 }}
          pannable
          zoomable
          nodeColor={(node) => MINIMAP_COLORS[node.type ?? ''] ?? 'var(--cv-edge)'}
          nodeStrokeWidth={0}
          ariaLabel="Board overview"
        />
        <Toolbar
          choice={choice}
          onChoose={chooseTrack}
          onReset={goHome}
          onResetLayout={resetLayout}
        />
      </ReactFlow>
    </div>
  );
}

/**
 * The desktop canvas (spec §4). Default export because `next/dynamic` in ViewShell imports it.
 * The layout is built once from the project list and never depends on the track; see layout.ts.
 */
export default function CanvasView() {
  const { projects } = useSiteData();
  const board = useMemo(() => buildBoard({ projects }), [projects]);
  // The mini browser: outside links open here instead of leaving the portfolio.
  const [browser, dispatch] = useReducer(browserReducer, null);

  return (
    <main
      id="main"
      tabIndex={-1}
      aria-label="Portfolio canvas"
      className="canvas-theme h-dvh w-full"
      onClick={(event) => {
        const address = linkForBrowser(event.nativeEvent, window.location.origin);
        if (!address) return;
        event.preventDefault();
        dispatch({ type: 'open', address });
      }}
    >
      <ReactFlowProvider>
        <Board board={board} />
      </ReactFlowProvider>
      {browser && (
        <MiniBrowser
          state={browser}
          dispatch={dispatch}
          onClose={() => dispatch({ type: 'close' })}
        />
      )}
    </main>
  );
}
