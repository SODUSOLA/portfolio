'use client';

import { useEffect, useEffectEvent, useRef } from 'react';
import type { FishKind } from './fish-settings';
import type { PixelBox } from './tanks';

/**
 * The canvas for the 3D welcome (Amendment 4). It asks for Three.js only when it appears, as a
 * separate download, so nobody who never sees the welcome pays for it.
 *
 * It tells the parent how it is doing:
 *  - `onReady` once the scene is drawing;
 *  - `onNameReady` once the glass letters are on screen (they arrive a moment later, after their
 *    own small font download);
 *  - `onFishReady` once the fish are in the tanks;
 *  - `onUnavailable` if the browser has no WebGL, the download failed, or the graphics are taken
 *    away later, so the parent can show the 2D welcome.
 * Pointing at or tapping a fish shows its name in a small tag beside it (`interact.ts`). The
 * pointer is heard on the whole welcome screen, since the name's box lies over the canvas.
 *
 * It is all decoration: hidden from screen readers.
 */
export function Scene3D({
  lines,
  fish,
  onReady,
  onNameReady,
  onFishReady,
  onUnavailable,
}: {
  /** The name, one entry per line, to be drawn as glass letters. */
  lines?: string[];
  /** The fish to put in the letters (see `planFish`). */
  fish?: FishKind[];
  onReady?: () => void;
  onNameReady?: () => void;
  onFishReady?: () => void;
  onUnavailable?: () => void;
}) {
  const canvas = useRef<HTMLCanvasElement>(null);
  const label = useRef<HTMLDivElement>(null);
  // Always the latest callbacks, without restarting the scene whenever the parent re-renders.
  const ready = useEffectEvent(() => onReady?.());
  const nameReady = useEffectEvent(() => onNameReady?.());
  const fishReady = useEffectEvent(() => onFishReady?.());
  const currentFish = useEffectEvent(() => fish);
  const unavailable = useEffectEvent(() => onUnavailable?.());

  // Where the HTML name sits on the canvas: the glass letters fill exactly that box. Asked for
  // again on every resize, so the layout itself can stay in CSS.
  const nameBox = useEffectEvent((): PixelBox | null => {
    const element = canvas.current;
    const name = element?.closest('[data-welcome]')?.querySelector('[data-welcome-name]');
    if (!element || !name) return null;
    const area = element.getBoundingClientRect();
    const box = name.getBoundingClientRect();
    return {
      left: box.left - area.left,
      top: box.top - area.top,
      width: box.width,
      height: box.height,
    };
  });

  // The scene starts over only if the name or the fish change, not on every render.
  const text = lines?.join('\n');
  const fishKey = fish ? JSON.stringify(fish) : undefined;

  useEffect(() => {
    let cancelled = false;
    let dispose: (() => void) | undefined;

    import('./scene')
      .then(({ createScene }) => {
        if (cancelled || !canvas.current) return;
        const debug = new URLSearchParams(window.location.search).get('scene') === 'debug';
        const target = canvas.current.closest<HTMLElement>('[data-welcome]') ?? canvas.current;
        dispose = createScene(canvas.current, {
          debug,
          lines: text?.split('\n'),
          nameBox: () => nameBox(),
          onNameReady: () => nameReady(),
          fish: currentFish(),
          onFishReady: () => fishReady(),
          pointer: label.current ? { target, label: label.current } : undefined,
          onContextLost: () => unavailable(),
        }).dispose;
        ready();
      })
      .catch(() => {
        if (!cancelled) unavailable();
      });

    return () => {
      cancelled = true;
      dispose?.();
    };
  }, [text, fishKey]);

  return (
    <>
      <canvas ref={canvas} className="welcome-3d" aria-hidden="true" data-testid="welcome-3d" />
      <div
        ref={label}
        className="welcome-tip"
        aria-hidden="true"
        data-testid="welcome-tip"
        hidden
      />
    </>
  );
}
