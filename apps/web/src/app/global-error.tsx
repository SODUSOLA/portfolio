'use client';

import './globals.css';

/**
 * The last safety net: used only when the ROOT layout itself fails, so it must bring its own
 * <html> and <body>. Everyday failures (API down) are handled by error.tsx instead.
 */
export default function GlobalError({ reset }: { error: Error; reset: () => void }) {
  return (
    <html lang="en">
      <body>
        <main id="main" className="mx-auto max-w-md space-y-4 px-5 py-20 text-center">
          <h1 className="text-2xl font-bold">Something went badly wrong</h1>
          <p role="alert" className="text-muted">
            The page could not be displayed. Please try again.
          </p>
          <button
            type="button"
            onClick={reset}
            className="rounded-full bg-accent px-5 py-2 font-medium text-accent-ink"
          >
            Try again
          </button>
        </main>
      </body>
    </html>
  );
}
