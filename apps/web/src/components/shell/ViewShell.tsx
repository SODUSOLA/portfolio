'use client';

import dynamic from 'next/dynamic';
import type { ReactNode } from 'react';
import { DESKTOP_QUERY } from '@/lib/config';
import { useMediaQuery } from '@/lib/use-media-query';
import { useReleaseLink } from './release-link';
import { useViewPreference } from './view-preference';

/**
 * The desktop canvas is loaded with a dynamic import, so its code (React Flow etc. from step 8)
 * becomes a separate JS chunk that is only requested when this component actually renders, which
 * only happens on desktop-width screens. Mobile never downloads it (spec §5 / §13).
 * `ssr: false`: the canvas needs browser APIs and the server always sends the simple view anyway.
 */
const CanvasView = dynamic(() => import('@/components/canvas/CanvasView'), {
  ssr: false,
  loading: () => <p className="p-8 text-muted">Loading the canvas…</p>,
});

/**
 * Decides which of the two views to show (spec §4 "View switching"):
 *   - phones                            -> simple view, always
 *   - desktops and tablets              -> canvas, unless the visitor chose "simple view"
 *                                          (remembered in localStorage), or came by a link to
 *                                          a changelog release (this visit only, not saved)
 * "Desktops and tablets" is DESKTOP_QUERY; a phone asked for the desktop site matches it too.
 * Resizing across the breakpoint switches live.
 *
 * `children` is the simple view. It is rendered on the server, so the HTML a crawler or a slow
 * phone receives already contains the real content. The server can't know the screen width, so
 * until the browser reports it (`data-view="pending"`) CSS hides the simple view on wide screens
 * to avoid a flash before the canvas takes over (see globals.css).
 */
export function ViewShell({ children }: { children: ReactNode }) {
  const isDesktop = useMediaQuery(DESKTOP_QUERY);
  const [preference, setPreference] = useViewPreference();
  const byReleaseLink = useReleaseLink();

  const showCanvas = isDesktop === true && preference === 'auto' && !byReleaseLink;
  const view = isDesktop === undefined ? 'pending' : showCanvas ? 'canvas' : 'simple';

  return (
    <div data-view={view}>
      {showCanvas ? <CanvasView /> : <div data-simple-view>{children}</div>}

      {/* The toggle only exists where there is a choice to make: where the canvas is available. */}
      {isDesktop && (
        <button
          type="button"
          onClick={() => setPreference(showCanvas ? 'simple' : 'auto')}
          className="fixed bottom-4 right-4 z-50 rounded-full bg-accent px-4 py-2 text-sm font-medium text-accent-ink shadow-lg"
        >
          {showCanvas ? 'Switch to simple view' : 'Switch to canvas view'}
        </button>
      )}
    </div>
  );
}
