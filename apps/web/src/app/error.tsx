'use client';

import { useEffect } from 'react';

/**
 * Shown when the page throws, most likely because the API is down or cold-starting on a free host
 * (the server waits up to 10s for it, see lib/api.ts). `reset` re-renders the page, which asks the
 * API again.
 */
export default function ErrorPage({ error, reset }: { error: Error; reset: () => void }) {
  useEffect(() => {
    // Visible in the browser console, and in any error reporting added later.
    console.error(error);
  }, [error]);

  return (
    <main id="main" tabIndex={-1} className="mx-auto max-w-md space-y-4 px-5 py-20 text-center">
      <h1 className="text-2xl font-bold">Something went wrong</h1>
      <p role="alert" className="text-muted">
        The portfolio could not load its content just now. The server may be waking up, so try again
        in a few seconds.
      </p>
      <button
        type="button"
        onClick={reset}
        className="rounded-full bg-accent px-5 py-2 font-medium text-accent-ink"
      >
        Try again
      </button>
    </main>
  );
}
