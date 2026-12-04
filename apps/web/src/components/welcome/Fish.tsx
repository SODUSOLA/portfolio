import type { CSSProperties } from 'react';
import type { FishColour, FishSpec } from './fish-layout';

/**
 * One fish with a language or tool written on its side. Decorative (the parent layer is
 * `aria-hidden`). It is a flat paper-style fish: pastel body, ink
 * outline. Colours are the `--fish-*` tokens in globals.css, so no raw colour values live here.
 *
 * The drawing faces LEFT (eye at the left, tail at the right). A fish that swims right is drawn
 * mirrored (`flip`), so `data-direction` is the way it is going, not the way it is drawn.
 */
const BODY: Record<FishColour, string> = {
  yellow: 'fill-fish-yellow',
  pink: 'fill-fish-pink',
  mint: 'fill-fish-mint',
  sky: 'fill-fish-sky',
  lilac: 'fill-fish-lilac',
};

export function Fish({ fish }: { fish: FishSpec }) {
  const shape = `${BODY[fish.colour]} stroke-fish-ink stroke-[3]`;
  return (
    <span
      className="fish"
      data-testid="welcome-fish"
      data-direction={fish.flip ? 'right' : 'left'}
      style={
        {
          top: `${fish.top}%`,
          '--rest': `${fish.left}%`,
          '--duration': `${fish.duration}s`,
          '--delay': `${fish.delay}s`,
          // Never wider than a quarter of the screen, so phones are not crowded.
          width: `min(${fish.size}rem, 27vw)`,
        } as CSSProperties
      }
    >
      <svg
        viewBox="0 0 160 64"
        className="fish-body block h-auto w-full overflow-visible"
        strokeLinecap="round"
        strokeLinejoin="round"
      >
        {/* Only the shapes are mirrored: the writing stays the right way round. */}
        <g transform={fish.flip ? 'translate(160 0) scale(-1 1)' : undefined}>
          {/* Tail, top fin, body, then the eye. */}
          <path d="M114 32 L152 8 Q141 32 152 56 Z" className={`${shape} fish-tail`} />
          <path d="M52 10 Q70 -2 86 10" className={`${shape} fish-fin`} />
          <ellipse cx="66" cy="32" rx="56" ry="24" className={shape} />
          <circle cx="30" cy="27" r="3.5" className="fill-fish-ink stroke-0" />
        </g>
        <text
          x={fish.flip ? 84 : 76}
          y="37"
          textAnchor="middle"
          className="fill-fish-ink stroke-0"
          // Long names get a smaller size so they stay inside the body.
          style={{
            fontSize: fish.label.length > 9 ? 11.5 : fish.label.length > 7 ? 12.5 : 14,
            fontWeight: 800,
          }}
        >
          {fish.label}
        </text>
      </svg>
    </span>
  );
}
