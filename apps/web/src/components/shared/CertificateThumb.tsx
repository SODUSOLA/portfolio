'use client';

import { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';

/**
 * Shared by both views, so it lives outside `components/canvas/` (the simple view must not import
 * canvas code).
 *
 * The small certificate picture on a canvas note. Hovering it (or focusing it with the keyboard, or
 * tapping it on a touch screen) shows the WHOLE certificate, big, next to it.
 *
 * Why a portal: the frame clips its content (`overflow: hidden`) and the board is scaled by the
 * camera's zoom, so a pop-up inside the note would be cut off and shrunk. The preview is instead
 * drawn straight on the page at a fixed size, whatever the zoom, and it never takes the pointer
 * (`pointer-events: none`), so it can't flicker the hover it came from.
 */

const MAX_WIDTH = 640;
const MARGIN = 16;

const clamp = (value: number, min: number, max: number) =>
  Math.min(Math.max(value, min), Math.max(min, max));

function placePreview(anchor: DOMRect) {
  const width = Math.min(MAX_WIDTH, window.innerWidth - MARGIN * 2);
  return {
    width,
    // Centred on the thumbnail, then pushed back inside the window.
    left: clamp(
      anchor.left + anchor.width / 2 - width / 2,
      MARGIN,
      window.innerWidth - width - MARGIN,
    ),
    // The image's height isn't known yet, so keep its middle in the central band of the window:
    // with the 80% height limit on the image it can then never run off the top or the bottom.
    top: clamp(anchor.top + anchor.height / 2, window.innerHeight * 0.4, window.innerHeight * 0.6),
  };
}

export function CertificateThumb({ src, title }: { src: string; title: string }) {
  const button = useRef<HTMLButtonElement>(null);
  const [anchor, setAnchor] = useState<DOMRect | null>(null);

  const show = () => button.current && setAnchor(button.current.getBoundingClientRect());
  const hide = () => setAnchor(null);

  // Zooming or scrolling the board moves the thumbnail away from where the preview was placed.
  useEffect(() => {
    if (!anchor) return;
    window.addEventListener('wheel', hide, { passive: true });
    return () => window.removeEventListener('wheel', hide);
  }, [anchor]);

  // `window` is only touched once the visitor has hovered (never while rendering on the server).
  const style = anchor && placePreview(anchor);

  return (
    <>
      <button
        ref={button}
        type="button"
        data-no-zoom
        aria-label={`Preview the full ${title} certificate`}
        aria-expanded={anchor !== null}
        onMouseEnter={show}
        onMouseLeave={hide}
        onFocus={show}
        onBlur={hide}
        onClick={() => (anchor ? hide() : show())}
        className="mb-2 block w-full cursor-zoom-in rounded focus-visible:outline-2 focus-visible:outline-offset-2"
      >
        {/* Plain <img>: a small static file; lazy loading is enough. */}
        <img
          src={src}
          alt={`${title} certificate`}
          loading="lazy"
          className="h-24 w-full rounded border border-cv-note-ink/40 object-cover"
        />
      </button>
      {style &&
        createPortal(
          <div
            data-testid="certificate-preview"
            // `canvas-theme` brings the board's colours along, since this sits outside the board.
            className="canvas-theme pointer-events-none fixed z-[1000] -translate-y-1/2 rounded-xl border-2 border-cv-line p-2 shadow-2xl"
            style={style}
          >
            {/* Decorative: the thumbnail already has the alt text. */}
            <img
              src={src}
              alt=""
              className="max-h-[80vh] w-full rounded-md bg-white object-contain"
            />
          </div>,
          document.body,
        )}
    </>
  );
}
