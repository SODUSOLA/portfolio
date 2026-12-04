'use client';

import { useEffect, useState } from 'react';

/** How long "Link copied" stays up. */
const MESSAGE_MS = 4000;

type State = { kind: 'idle' } | { kind: 'copied' } | { kind: 'manual'; url: string };

/**
 * Copies the address of one release (Simple View amendment §D8). Where the Clipboard API is
 * missing or refuses (an insecure page, a blocked permission), the address is shown, selected, to
 * be copied by hand.
 */
export function CopyLink({ anchor, name }: { anchor: string; name: string }) {
  const [state, setState] = useState<State>({ kind: 'idle' });

  useEffect(() => {
    if (state.kind !== 'copied') return;
    const timer = window.setTimeout(() => setState({ kind: 'idle' }), MESSAGE_MS);
    return () => window.clearTimeout(timer);
  }, [state]);

  async function copy() {
    const url = new URL(`#${anchor}`, window.location.href).href;
    // Emptied first, so that copying twice is announced twice.
    setState({ kind: 'idle' });
    try {
      await navigator.clipboard.writeText(url);
      setState({ kind: 'copied' });
    } catch {
      setState({ kind: 'manual', url });
    }
  }

  return (
    <div className="flex flex-wrap items-center gap-y-2 text-sm">
      {/* Always in the page, so screen readers are already listening when the words arrive. */}
      <p aria-live="polite" className="text-muted not-empty:mr-2">
        {state.kind === 'copied' && (
          <>
            Link copied<span className="sr-only"> to {name}</span>
          </>
        )}
        {state.kind === 'manual' && 'Copy this link:'}
      </p>
      {state.kind === 'manual' && (
        <input
          readOnly
          value={state.url}
          aria-label={`Link to ${name}`}
          ref={(field) => field?.focus()}
          onFocus={(event) => event.currentTarget.select()}
          className="mr-2 w-64 max-w-full rounded-md border border-card-line bg-surface px-2 py-1"
        />
      )}
      <button
        type="button"
        onClick={copy}
        className="rounded-md border border-card-line px-2.5 py-1 text-muted hover:text-ink"
      >
        Copy link<span className="sr-only"> to {name}</span>
      </button>
    </div>
  );
}
