import type { AvatarState } from '@/lib/order-form';

/**
 * The Kitchen's little chef (Amendment 3 §E), drawn as a black-and-white stickman: a round head
 * with two eyes, a tall cylindrical chef's cap, and stick arms. It has exactly four poses, matching
 * the order form's state: `idle`, `chopping` (visitor is filling the form), `stirring` (order is
 * being sent) and `serving` (order received). Adding a fifth state needs Daniel's OK.
 *
 * - "Black and white" means the theme's own two tokens: the ink colour for every line and eye, and
 *   the background colour for the fills, so the chef is black on white in the light themes and
 *   white on black on the dark board. Only palette tokens from `globals.css` are used.
 * - Each pose is a complete, STILL drawing. The motion (blinking, chopping, stirring, steam) is
 *   extra, done with CSS keyframes in `globals.css` (`.chef-*`), and it is switched off under
 *   `prefers-reduced-motion`, which leaves the still pose.
 * - It is decoration: `aria-hidden`. The order form's live region carries the actual messages.
 */

type Variant = 'canvas' | 'simple';

/** Full class names (not built from pieces) so Tailwind can see them. */
const PALETTE: Record<Variant, { ink: string; eye: string; paper: string }> = {
  canvas: { ink: 'stroke-cv-ink', eye: 'fill-cv-ink', paper: 'fill-cv-bg' },
  simple: { ink: 'stroke-ink', eye: 'fill-ink', paper: 'fill-page' },
};

export function ChefAvatar({
  state,
  variant,
  className = '',
}: {
  state: AvatarState;
  variant: Variant;
  className?: string;
}) {
  const c = PALETTE[variant];
  /** An open line: stick limbs, the board, steam. */
  const stick = `fill-none ${c.ink} stroke-[3]`;
  /** A closed shape (the cap, head, pot, dish): outlined and filled with the background. */
  const shape = `${c.paper} ${c.ink} stroke-[3]`;

  return (
    <svg
      viewBox="0 0 120 120"
      role="presentation"
      aria-hidden="true"
      focusable="false"
      data-testid="chef-avatar"
      data-state={state}
      className={`chef h-24 w-24 shrink-0 ${className}`}
      strokeLinecap="round"
      strokeLinejoin="round"
    >
      {/* Body and legs (one stick each). */}
      <path d="M60 62 V92 M60 92 L48 114 M60 92 L72 114" className={stick} />

      {/* The four poses. Only the current one is drawn. */}
      {state === 'idle' && (
        <g data-pose="idle">
          {/* Arms hang at the sides. */}
          <path d="M60 72 L44 88 M60 72 L76 88" className={stick} />
        </g>
      )}

      {state === 'chopping' && (
        <g data-pose="chopping">
          {/* Board with a carrot on it. */}
          <path d="M66 102 H106" className={`${stick} stroke-[4]`} />
          <path d="M74 98 H90" className={stick} />
          {/* Left arm steadies the food. */}
          <path d="M60 72 L50 88 L72 98" className={stick} />
          {/* Right arm chops with a knife: it pivots at the shoulder. */}
          <g className="chef-chop">
            <path d="M60 72 L80 70 L92 56" className={stick} />
            <path d="M92 56 L98 40" className={`${stick} stroke-[5]`} />
          </g>
          {/* Chop marks. */}
          <path d="M96 94 l-3 -4 M102 94 l3 -4" className={stick} />
        </g>
      )}

      {state === 'stirring' && (
        <g data-pose="stirring">
          {/* Pot. */}
          <path d="M70 84 H106 V102 H70 Z" className={shape} />
          {/* Steam. */}
          <path d="M78 76 q-3 -4 0 -8" className={`${stick} chef-steam`} />
          <path d="M88 76 q3 -4 0 -8" className={`${stick} chef-steam chef-steam-2`} />
          <path d="M98 76 q-3 -4 0 -8" className={`${stick} chef-steam chef-steam-3`} />
          {/* Left arm rests. */}
          <path d="M60 72 L44 88" className={stick} />
          {/* Right arm and spoon swing together over the pot. */}
          <g className="chef-stir">
            <path d="M60 72 L78 72 L88 62" className={stick} />
            <path d="M88 62 V92" className={`${stick} stroke-[4]`} />
          </g>
        </g>
      )}

      {state === 'serving' && (
        <g data-pose="serving" className="chef-serve">
          {/* Both arms hold out a covered dish. */}
          <path d="M60 72 L36 90 M60 72 L84 90" className={stick} />
          <path d="M22 92 H98" className={`${stick} stroke-[4]`} />
          <path d="M34 92 C34 74 86 74 86 92 Z" className={shape} />
          <circle cx="60" cy="77" r="2.5" className={`${c.eye} stroke-0`} />
        </g>
      )}

      {/* Head, eyes and mouth, drawn over the body. */}
      <circle cx="60" cy="46" r="16" className={shape} />
      {state === 'serving' ? (
        // Eyes shut in a smile.
        <g className={stick} data-part="eyes-closed">
          <path d="M51 44 q3 -4 6 0" />
          <path d="M63 44 q3 -4 6 0" />
        </g>
      ) : (
        <g className="chef-blink" data-part="eyes-open">
          <circle cx="54" cy="44" r="2.6" className={`${c.eye} stroke-0`} />
          <circle cx="66" cy="44" r="2.6" className={`${c.eye} stroke-0`} />
        </g>
      )}
      <path d="M54 52 q6 5 12 0" className={stick} />

      {/* The cylindrical chef's cap: straight sides, flat round top, a band at the bottom. */}
      <g className={state === 'serving' ? 'chef-hat-tip' : undefined} data-part="hat">
        <path d="M44 32 V10 H76 V32" className={shape} />
        <ellipse cx="60" cy="10" rx="16" ry="4" className={shape} />
        <path d="M44 26 H76" className={stick} />
      </g>
    </svg>
  );
}
