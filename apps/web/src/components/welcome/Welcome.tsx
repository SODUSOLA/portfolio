'use client';

import {
  useEffect,
  useMemo,
  useRef,
  useState,
  type KeyboardEvent,
  type PointerEvent,
  type ReactNode,
  type WheelEvent,
} from 'react';
import { useSiteData } from '@/components/SiteDataProvider';
import { REDUCED_MOTION_QUERY, WELCOME_QUERY } from '@/lib/config';
import { useMediaQuery } from '@/lib/use-media-query';
import { Fish } from './Fish';
import { layoutFish, pickFish } from './fish-layout';
import { planFish } from './scene3d/fish-settings';
import { Scene3D } from './scene3d/Scene3D';

/**
 * The full-screen welcome (Amendment 4): the name, very large, over an aquarium whose fish are
 * the languages and tools Daniel uses. Swiping up lifts it away and reveals the portfolio: the
 * canvas on desktop, the simple view on phones (the view shell decides, this only covers it).
 *
 * How it behaves:
 *  - It shows on every visit, from the very first paint (it is in the server HTML), so there is no
 *    flash of the page underneath. The page content stays in the HTML for search engines.
 *  - "Swipe up" works by finger, by dragging with a mouse, by the mouse wheel, and from the
 *    keyboard (Enter, Space, the arrow keys, Page Down, Escape). The line at the bottom is also a
 *    real button, so screen readers and keyboards always have a way in. There is no separate
 *    "Continue" button.
 *  - While it is open the page underneath is `inert`, so keyboards and screen readers cannot reach
 *    it. Without JavaScript the overlay is hidden (see the <noscript> rule) and nothing is inert.
 *  - Everything that moves is switched off under `prefers-reduced-motion` (see globals.css).
 *  - It is for tablets and up (`WELCOME_QUERY`). On a phone it never appears: the visitor lands
 *    straight on the simple view. The CSS hides it from the first paint, so there is no flash.
 *  - On tablets and up a 3D scene (`scene3d/`) is drawn over the water. If the browser cannot do
 *    WebGL, or reduced motion is on, the 2D aquarium stays as it is. Once the 3D fish are in the
 *    letters the 2D fish fade out, so no skill is shown twice.
 */

/** A drag counts as a swipe past this many pixels up, or when it is quick enough. */
const SWIPE_DISTANCE = 90;
const SWIPE_SPEED = 0.6; // pixels per millisecond
/** A drag only starts after this much movement, so a plain tap still reaches the button. */
const DRAG_SLOP = 8;
/** How long the lift-away takes before the overlay is removed from the page. */
const LEAVE_MS = 520;

export function Welcome({ children }: { children: ReactNode }) {
  const { profile, skills } = useSiteData();
  const fish = layoutFish(pickFish(skills));
  // The same skills as 3D fish in the glass letters (when the 3D scene is on).
  const fishPlan = useMemo(() => planFish(skills), [skills]);

  const wide = useMediaQuery(WELCOME_QUERY); // undefined until the browser reports its width
  const reducedMotion = useMediaQuery(REDUCED_MOTION_QUERY);
  const [open, setOpen] = useState(true);
  const [sceneReady, setSceneReady] = useState(false);
  const [sceneFailed, setSceneFailed] = useState(false);
  // True once the glass letters are showing: the HTML name then steps aside (it stays for readers).
  const [nameReady, setNameReady] = useState(false);
  // True once 3D fish are swimming in the letters: the 2D fish then step aside.
  const [fishReady, setFishReady] = useState(false);
  const [leaving, setLeaving] = useState(false);
  const [dragY, setDragY] = useState(0);
  const [dragging, setDragging] = useState(false);

  const page = useRef<HTMLDivElement>(null);
  const overlay = useRef<HTMLDivElement>(null);
  const drag = useRef<{ y: number; time: number; active: boolean } | null>(null);

  // On a phone there is no welcome at all (it shows from tablet width up).
  const active = open && wide !== false;
  // 3D only once the browser has said the visitor allows motion; never on a phone.
  const show3d = wide === true && reducedMotion === false && !sceneFailed;

  // The page underneath cannot be reached while the welcome is up. Set after hydration, so the
  // server HTML (and anyone without JavaScript) is never locked out.
  useEffect(() => {
    if (page.current) page.current.inert = active && !leaving;
  }, [active, leaving]);

  // Move keyboard focus into the welcome when it opens.
  useEffect(() => {
    overlay.current?.focus();
  }, []);

  function enter() {
    if (leaving) return;
    setLeaving(true);
    setDragY(0);
    window.setTimeout(() => setOpen(false), LEAVE_MS);
  }

  function onPointerDown(event: PointerEvent<HTMLDivElement>) {
    drag.current = { y: event.clientY, time: event.timeStamp, active: false };
  }

  function onPointerMove(event: PointerEvent<HTMLDivElement>) {
    const start = drag.current;
    if (!start) return;
    const dy = event.clientY - start.y;
    if (!start.active && Math.abs(dy) < DRAG_SLOP) return;
    if (!start.active) {
      start.active = true;
      setDragging(true);
      // Keep following the finger or mouse even if it leaves the screen.
      event.currentTarget.setPointerCapture?.(event.pointerId);
    }
    // Only upward movement lifts the screen; dragging down does nothing.
    setDragY(Math.min(dy, 0));
  }

  function onPointerEnd(event: PointerEvent<HTMLDivElement>) {
    const start = drag.current;
    drag.current = null;
    if (!start?.active) return;
    setDragging(false);
    if (event.currentTarget.hasPointerCapture?.(event.pointerId)) {
      event.currentTarget.releasePointerCapture(event.pointerId);
    }
    const dy = event.clientY - start.y;
    const speed = -dy / Math.max(event.timeStamp - start.time, 1);
    if (-dy > SWIPE_DISTANCE || (-dy > DRAG_SLOP * 3 && speed > SWIPE_SPEED)) enter();
    else setDragY(0); // not far enough: spring back
  }

  function onWheel(event: WheelEvent<HTMLDivElement>) {
    // Scrolling down moves the content up, the same direction as a swipe up.
    if (event.deltaY > 20) enter();
  }

  function onKeyDown(event: KeyboardEvent<HTMLDivElement>) {
    if (['Enter', ' ', 'ArrowUp', 'ArrowDown', 'PageDown', 'Escape'].includes(event.key)) {
      event.preventDefault();
      enter();
    }
  }

  const { role, tagline } = profile.welcome ?? {};
  // The welcome shows the first name only, in capitals (the page itself keeps the full name). The
  // HTML name stays in normal case, so screen readers say it as a word and not letter by letter;
  // CSS draws it in capitals, the same as the glass letters.
  const firstName = profile.name.split(' ')[0] ?? profile.name;
  const glassLines = [firstName.toUpperCase()];

  return (
    <>
      <div ref={page}>{children}</div>

      {active && (
        <>
          <noscript>
            <style>{'[data-welcome]{display:none}'}</style>
          </noscript>
          <div
            ref={overlay}
            role="dialog"
            aria-modal="true"
            aria-label="Welcome"
            tabIndex={-1}
            data-welcome
            data-testid="welcome"
            data-leaving={leaving || undefined}
            data-3d={sceneReady || undefined}
            data-name-3d={nameReady || undefined}
            data-fish-3d={fishReady || undefined}
            onPointerDown={onPointerDown}
            onPointerMove={onPointerMove}
            onPointerUp={onPointerEnd}
            onPointerCancel={onPointerEnd}
            onWheel={onWheel}
            onKeyDown={onKeyDown}
            className="welcome"
            style={{
              transform: leaving ? 'translateY(-100%)' : `translateY(${dragY}px)`,
              // Follow the finger without delay; glide when letting go or leaving.
              transition: dragging ? 'none' : `transform ${LEAVE_MS}ms ease`,
            }}
          >
            {/* The aquarium: light, weed, bubbles and fish. All decoration. */}
            <div className="welcome-water" aria-hidden="true" data-testid="welcome-water">
              <div className="welcome-light" />
              {show3d && (
                <Scene3D
                  lines={glassLines}
                  fish={fishPlan}
                  onReady={() => setSceneReady(true)}
                  onNameReady={() => setNameReady(true)}
                  onFishReady={() => setFishReady(true)}
                  onUnavailable={() => {
                    setSceneFailed(true);
                    // The graphics can be lost after the 3D has taken over: hand the name and
                    // the fish back to the 2D welcome.
                    setSceneReady(false);
                    setNameReady(false);
                    setFishReady(false);
                  }}
                />
              )}
              {BUBBLES.map((bubble) => (
                <span
                  key={bubble.left}
                  className="bubble"
                  style={{
                    left: `${bubble.left}%`,
                    width: `${bubble.size}rem`,
                    height: `${bubble.size}rem`,
                    animationDuration: `${bubble.duration}s`,
                    animationDelay: `${bubble.delay}s`,
                  }}
                />
              ))}
              <svg viewBox="0 0 400 120" preserveAspectRatio="none" className="welcome-weed">
                {WEED.map((d, index) => (
                  <path key={d} d={d} className={`weed weed-${(index % 3) + 1}`} />
                ))}
              </svg>
              {fish.map((spec) => (
                <Fish key={spec.label} fish={spec} />
              ))}
            </div>

            <div className="welcome-text">
              {/* A paragraph, not a heading: the page itself already has its own <h1>. */}
              <p className="welcome-name" data-welcome-name>
                {firstName}
              </p>
              {role && <p className="welcome-role">{role}</p>}
              {tagline && <p className="welcome-tagline">{tagline}</p>}
            </div>

            <button type="button" className="welcome-hint" onClick={enter}>
              <svg
                viewBox="0 0 24 24"
                width="28"
                height="28"
                fill="none"
                stroke="currentColor"
                strokeWidth="2.5"
                strokeLinecap="round"
                strokeLinejoin="round"
                aria-hidden="true"
                className="welcome-arrow"
              >
                <path d="m6 14 6-6 6 6" />
                <path d="m6 20 6-6 6 6" />
              </svg>
              <span>Swipe up to enter</span>
            </button>
          </div>
        </>
      )}
    </>
  );
}

/** Bubbles rising through the water: fixed values, so the server and browser agree. */
const BUBBLES = [
  { left: 6, size: 0.6, duration: 11, delay: -2 },
  { left: 17, size: 1.1, duration: 15, delay: -9 },
  { left: 29, size: 0.5, duration: 9, delay: -5 },
  { left: 41, size: 0.9, duration: 13, delay: -11 },
  { left: 53, size: 0.7, duration: 10, delay: -1 },
  { left: 64, size: 1.3, duration: 17, delay: -7 },
  { left: 76, size: 0.5, duration: 12, delay: -4 },
  { left: 88, size: 0.9, duration: 14, delay: -10 },
] as const;

/** Blades of weed along the bottom edge (paths in a 400 x 120 box). */
const WEED = [
  'M20 120 C10 90 34 70 20 40 C16 28 22 18 26 10 C30 26 24 40 36 62 C46 82 30 100 34 120 Z',
  'M92 120 C84 96 104 80 94 54 C90 42 94 34 98 26 C102 42 98 54 106 72 C114 90 102 104 104 120 Z',
  'M168 120 C160 100 178 84 170 62 C167 52 170 44 174 38 C178 52 174 62 182 78 C188 92 178 106 180 120 Z',
  'M262 120 C254 94 274 78 264 50 C260 38 264 30 268 22 C272 38 268 50 276 68 C284 88 272 104 274 120 Z',
  'M338 120 C330 98 350 82 340 58 C337 48 340 40 344 32 C348 46 344 58 352 74 C358 90 348 106 350 120 Z',
  'M384 120 C378 104 392 94 386 76 C384 70 386 64 389 58 C392 70 390 78 396 90 C400 100 392 110 394 120 Z',
] as const;
