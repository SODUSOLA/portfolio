import { Handle, Position } from '@xyflow/react';
import type { CSSProperties, ReactNode } from 'react';

/**
 * Invisible connection points on all four sides of a node. The arrows in layout.ts name a side
 * ('t' | 'r' | 'b' | 'l'). `isConnectable={false}`: visitors can't draw their own arrows.
 */
export function SideHandles() {
  return (
    <>
      <Handle id="t" type="source" position={Position.Top} isConnectable={false} />
      <Handle id="r" type="source" position={Position.Right} isConnectable={false} />
      <Handle id="b" type="source" position={Position.Bottom} isConnectable={false} />
      <Handle id="l" type="source" position={Position.Left} isConnectable={false} />
    </>
  );
}

/**
 * The dark panel every section lives in. The title is a real <button>: it is what keyboard users
 * tab to, and activating it zooms the camera to this frame (the click bubbles up to the board's
 * `onNodeClick`, so the button needs no handler of its own).
 */
export function Frame({
  title,
  dimmed = false,
  level = 2,
  children,
}: {
  title: string;
  dimmed?: boolean;
  level?: 1 | 2;
  children: ReactNode;
}) {
  const Heading = level === 1 ? 'h1' : 'h2';
  return (
    <section
      aria-label={title}
      className={`cv-frame ${dimmed ? 'cv-dim' : ''}`}
      data-dimmed={dimmed ? 'true' : undefined}
    >
      <SideHandles />
      <Heading className={`${level === 1 ? 'text-6xl' : 'text-4xl'} font-extrabold leading-tight`}>
        <button
          type="button"
          aria-label={`Zoom to ${title}`}
          className="cursor-zoom-in text-left hover:underline"
        >
          {title}
        </button>
      </Heading>
      {children}
    </section>
  );
}

export type NoteColor = 'yellow' | 'pink' | 'mint' | 'sky' | 'lilac';

export const NOTE_BG: Record<NoteColor, string> = {
  yellow: 'bg-cv-yellow',
  pink: 'bg-cv-pink',
  mint: 'bg-cv-mint',
  sky: 'bg-cv-sky',
  lilac: 'bg-cv-lilac',
};

export const NOTE_COLORS: NoteColor[] = ['yellow', 'mint', 'pink', 'sky', 'lilac'];

/** Pick a note colour by position, so neighbouring notes differ. */
export function noteColor(index: number): NoteColor {
  return NOTE_COLORS[index % NOTE_COLORS.length]!;
}

/** A sticky note. `dimmed` fades it (used for items that are not on the selected track). */
export function Note({
  color,
  dimmed = false,
  tilt = 0,
  className = '',
  style,
  children,
}: {
  color: NoteColor;
  dimmed?: boolean;
  tilt?: number;
  className?: string;
  style?: CSSProperties;
  children: ReactNode;
}) {
  return (
    <div
      className={`cv-note nodrag nopan ${NOTE_BG[color]} ${dimmed ? 'cv-dim' : ''} ${className}`}
      data-dimmed={dimmed ? 'true' : undefined}
      style={{ transform: tilt ? `rotate(${tilt}deg)` : undefined, ...style }}
    >
      {children}
    </div>
  );
}

/** Small label above a note's text ("The problem", "Stack", ...). */
export function NoteLabel({ children }: { children: ReactNode }) {
  return <p className="mb-1 text-sm font-extrabold uppercase tracking-wider">{children}</p>;
}
