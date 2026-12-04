import type { Diagram } from '@portfolio/shared';

/**
 * A project's architecture diagram (the `diagram` field of projects.json), drawn as a small static
 * SVG. It is deliberately NOT a second React Flow: one board is enough, and a plain SVG is light,
 * scales to any frame and is easy to describe to screen readers.
 *
 * `x` / `y` in the JSON are the CENTRE of each box (in the diagram's own units).
 */

const BOX_WIDTH = 220;
const LINE_HEIGHT = 22;
const BOX_PADDING = 12;
const CHARS_PER_LINE = 22;
const MARGIN = 20;

export interface DiagramBox {
  id: string;
  lines: string[];
  x: number; // top-left, in diagram units after the margin shift (0 = left edge of the viewBox)
  y: number;
  width: number;
  height: number;
}

export interface DiagramLine {
  key: string;
  x1: number;
  y1: number;
  x2: number;
  y2: number;
}

export interface DiagramLayout {
  width: number;
  height: number;
  boxes: DiagramBox[];
  lines: DiagramLine[];
}

/** Greedy word wrap: break at spaces so no line is (much) longer than `max` characters. */
export function wrapLabel(label: string, max = CHARS_PER_LINE): string[] {
  const lines: string[] = [];
  let current = '';
  for (const word of label.split(/\s+/)) {
    if (current && `${current} ${word}`.length > max) {
      lines.push(current);
      current = word;
    } else {
      current = current ? `${current} ${word}` : word;
    }
  }
  if (current) lines.push(current);
  return lines;
}

/** Where the straight line from a box's centre toward (tx, ty) leaves the box. */
function edgePoint(box: DiagramBox, tx: number, ty: number): { x: number; y: number } {
  const cx = box.x + box.width / 2;
  const cy = box.y + box.height / 2;
  const dx = tx - cx;
  const dy = ty - cy;
  if (dx === 0 && dy === 0) return { x: cx, y: cy };
  // Scale the direction so it just touches the rectangle's border.
  const scale = Math.min(
    dx === 0 ? Infinity : box.width / 2 / Math.abs(dx),
    dy === 0 ? Infinity : box.height / 2 / Math.abs(dy),
  );
  return { x: cx + dx * scale, y: cy + dy * scale };
}

/** Pure geometry (no React), so it can be tested without a DOM. */
export function layoutDiagram(diagram: Diagram): DiagramLayout {
  const sized = diagram.nodes.map((node) => {
    const lines = wrapLabel(node.label);
    return {
      id: node.id,
      lines,
      cx: node.x,
      cy: node.y,
      width: BOX_WIDTH,
      height: lines.length * LINE_HEIGHT + BOX_PADDING * 2,
    };
  });

  const minX = Math.min(...sized.map((n) => n.cx - n.width / 2)) - MARGIN;
  const minY = Math.min(...sized.map((n) => n.cy - n.height / 2)) - MARGIN;
  const maxX = Math.max(...sized.map((n) => n.cx + n.width / 2)) + MARGIN;
  const maxY = Math.max(...sized.map((n) => n.cy + n.height / 2)) + MARGIN;

  const boxes: DiagramBox[] = sized.map((n) => ({
    id: n.id,
    lines: n.lines,
    x: n.cx - n.width / 2 - minX,
    y: n.cy - n.height / 2 - minY,
    width: n.width,
    height: n.height,
  }));
  const byId = new Map(boxes.map((box) => [box.id, box]));

  const lines: DiagramLine[] = [];
  for (const edge of diagram.edges) {
    const from = byId.get(edge.from);
    const to = byId.get(edge.to);
    if (!from || !to) continue; // the schema already guarantees both exist
    const start = edgePoint(from, to.x + to.width / 2, to.y + to.height / 2);
    const end = edgePoint(to, from.x + from.width / 2, from.y + from.height / 2);
    lines.push({ key: `${edge.from}->${edge.to}`, x1: start.x, y1: start.y, x2: end.x, y2: end.y });
  }

  return { width: maxX - minX, height: maxY - minY, boxes, lines };
}

export function ProjectDiagram({ diagram, title }: { diagram: Diagram; title: string }) {
  const layout = layoutDiagram(diagram);
  const labelOf = new Map(diagram.nodes.map((node) => [node.id, node.label]));
  // A screen reader can't see the picture, so describe it as a list of connections.
  const description = diagram.edges
    .map((edge) => `${labelOf.get(edge.from)} to ${labelOf.get(edge.to)}`)
    .join('; ');
  const markerId = `arrow-${title.replace(/[^a-z0-9]+/gi, '-').toLowerCase()}`;

  return (
    <svg
      viewBox={`0 0 ${layout.width} ${layout.height}`}
      role="img"
      aria-label={`Architecture diagram for ${title}: ${description}`}
      className="h-full w-full"
    >
      <defs>
        <marker
          id={markerId}
          viewBox="0 0 10 10"
          refX="9"
          refY="5"
          markerWidth="8"
          markerHeight="8"
          orient="auto-start-reverse"
        >
          <path d="M0 0 L10 5 L0 10 z" fill="var(--cv-muted)" />
        </marker>
      </defs>
      {layout.lines.map((line) => (
        <line
          key={line.key}
          x1={line.x1}
          y1={line.y1}
          x2={line.x2}
          y2={line.y2}
          stroke="var(--cv-muted)"
          strokeWidth="2.5"
          markerEnd={`url(#${markerId})`}
        />
      ))}
      {layout.boxes.map((box) => (
        <g key={box.id}>
          <rect
            x={box.x}
            y={box.y}
            width={box.width}
            height={box.height}
            rx="10"
            fill="var(--cv-frame)"
            stroke="var(--cv-accent)"
            strokeWidth="2"
          />
          <text
            x={box.x + box.width / 2}
            y={box.y + BOX_PADDING + LINE_HEIGHT * 0.75}
            textAnchor="middle"
            fontSize="17"
            fill="var(--cv-ink)"
          >
            {box.lines.map((line, index) => (
              <tspan key={line} x={box.x + box.width / 2} dy={index === 0 ? 0 : LINE_HEIGHT}>
                {line}
              </tspan>
            ))}
          </text>
        </g>
      ))}
    </svg>
  );
}
