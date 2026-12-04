import type { Metadata } from 'next';

// A missing page should never be indexed.
export const metadata: Metadata = { title: 'Page not found', robots: { index: false } };

export default function NotFound() {
  return (
    <main id="main" tabIndex={-1} className="mx-auto max-w-md space-y-4 px-5 py-20 text-center">
      <h1 className="text-2xl font-bold">Page not found</h1>
      <p className="text-muted">That page doesn&apos;t exist, or it has moved.</p>
      <a
        href="/"
        className="inline-block rounded-full bg-accent px-5 py-2 font-medium text-accent-ink"
      >
        Back to the portfolio
      </a>
    </main>
  );
}
