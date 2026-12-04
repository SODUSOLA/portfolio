'use client';

import { useEffect } from 'react';

/**
 * Opens the release the address points at. A link to a folded release would otherwise arrive at a
 * heading with nothing under it. Renders nothing.
 */
export function OpenLinkedRelease() {
  useEffect(() => {
    function reveal() {
      const target = document.getElementById(window.location.hash.slice(1));
      const details = target?.matches('[data-release]') ? target.querySelector('details') : null;
      if (!details) return;
      details.open = true;
      // Straight there: someone arriving by a link should not watch the page travel to it.
      target!.scrollIntoView?.({ behavior: 'instant' });
    }
    reveal();
    window.addEventListener('hashchange', reveal);
    return () => window.removeEventListener('hashchange', reveal);
  }, []);

  return null;
}
