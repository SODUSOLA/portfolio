'use client';

import {
  useEffect,
  useRef,
  useState,
  type ActionDispatch,
  type ReactNode,
  type FormEvent,
  type KeyboardEvent,
  type PointerEvent,
} from 'react';
import {
  blocksEmbedding,
  hostOf,
  parseAddress,
  type BrowserAction,
  type BrowserState,
} from './browser';
import { GithubPreview } from './GithubPreview';
import { parseGithubRepo } from './github';

/**
 * A small floating browser on the canvas. Clicking an outside link opens it here instead of
 * leaving the portfolio; the address bar opens any other http(s) site.
 *
 * Honest limits, shown to the visitor rather than hidden:
 *  - Many sites (GitHub, LinkedIn, ...) forbid being shown inside another page. GitHub repos get
 *    a preview built from GitHub's API instead; for the other sites we know about, a card
 *    explains it and offers a new tab. For the rest the page is simply tried,
 *    and "Open in new tab" is always one click away.
 *  - Back/forward only know the addresses opened through this window, not clicks inside a page.
 */

/** Round-cornered square that holds an icon. The icon is decorative; the button carries the name. */
const ICON_BUTTON =
  'grid size-8 shrink-0 place-items-center rounded-md border border-cv-line hover:bg-cv-bg disabled:opacity-40 disabled:hover:bg-transparent';

/** One 24px outline icon. `children` are the SVG paths. */
function Icon({ children }: { children: ReactNode }) {
  return (
    <svg
      viewBox="0 0 24 24"
      width="18"
      height="18"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      {children}
    </svg>
  );
}

const BackIcon = () => (
  <Icon>
    <path d="M19 12H5" />
    <path d="m12 19-7-7 7-7" />
  </Icon>
);
const ForwardIcon = () => (
  <Icon>
    <path d="M5 12h14" />
    <path d="m12 5 7 7-7 7" />
  </Icon>
);
const ReloadIcon = () => (
  <Icon>
    <path d="M21 12a9 9 0 1 1-3-6.7" />
    <path d="M21 4v5h-5" />
  </Icon>
);
const CloseIcon = () => (
  <Icon>
    <path d="M18 6 6 18" />
    <path d="m6 6 12 12" />
  </Icon>
);
const GoIcon = () => (
  <Icon>
    <path d="M5 12h14" />
    <path d="m13 6 6 6-6 6" />
  </Icon>
);
const NewTabIcon = () => (
  <Icon>
    <path d="M15 3h6v6" />
    <path d="M10 14 21 3" />
    <path d="M18 13v6a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h6" />
  </Icon>
);

/** Keyed by the current address, so typing is reset whenever the page changes. */
function AddressBar({ address, onGo }: { address: string; onGo: (address: string) => void }) {
  const [text, setText] = useState(address);
  const [invalid, setInvalid] = useState(false);

  function submit(event: FormEvent) {
    event.preventDefault();
    const parsed = parseAddress(text);
    setInvalid(!parsed);
    if (parsed) onGo(parsed);
  }

  return (
    <form onSubmit={submit} className="flex min-w-0 flex-1 items-center gap-2">
      <input
        aria-label="Address"
        aria-invalid={invalid}
        aria-describedby={invalid ? 'mini-browser-error' : undefined}
        value={text}
        onChange={(event) => {
          setText(event.target.value);
          setInvalid(false);
        }}
        spellCheck={false}
        autoCapitalize="off"
        autoCorrect="off"
        className="min-w-0 flex-1 rounded-md border border-cv-line bg-cv-bg px-3 py-1 text-sm text-cv-ink"
      />
      <button type="submit" aria-label="Go" title="Go" className={ICON_BUTTON}>
        <GoIcon />
      </button>
      {invalid && (
        <span id="mini-browser-error" role="alert" className="text-sm text-cv-muted">
          Enter a web address, like example.com
        </span>
      )}
    </form>
  );
}

export function MiniBrowser({
  state,
  dispatch,
  onClose,
}: {
  state: BrowserState;
  dispatch: ActionDispatch<[BrowserAction]>;
  onClose: () => void;
}) {
  const address = state.history[state.index]!;
  const host = hostOf(address);
  // A GitHub repo can't be embedded, but its details can be shown instead (GithubPreview).
  const repo = parseGithubRepo(address);
  const blocked = !repo && blocksEmbedding(address);

  // `null` = centred by CSS. After the first drag it is an explicit pixel position.
  const [position, setPosition] = useState<{ x: number; y: number } | null>(null);
  const windowRef = useRef<HTMLDivElement>(null);
  const grab = useRef<{ dx: number; dy: number } | null>(null);

  // Move focus into the window when it opens, and give it back to the link when it closes.
  useEffect(() => {
    const opener = document.activeElement as HTMLElement | null;
    windowRef.current?.focus();
    return () => opener?.focus?.();
  }, []);

  function startDrag(event: PointerEvent<HTMLDivElement>) {
    // Buttons in the title bar are buttons, not handles.
    if ((event.target as HTMLElement).closest('button')) return;
    const box = windowRef.current!.getBoundingClientRect();
    grab.current = { dx: event.clientX - box.left, dy: event.clientY - box.top };
    event.currentTarget.setPointerCapture(event.pointerId);
  }

  function drag(event: PointerEvent<HTMLDivElement>) {
    if (!grab.current) return;
    // Keep the title bar on screen so the window can always be grabbed again.
    const x = Math.min(Math.max(event.clientX - grab.current.dx, 0), window.innerWidth - 120);
    const y = Math.min(Math.max(event.clientY - grab.current.dy, 0), window.innerHeight - 48);
    setPosition({ x, y });
  }

  function endDrag(event: PointerEvent<HTMLDivElement>) {
    grab.current = null;
    if (event.currentTarget.hasPointerCapture(event.pointerId)) {
      event.currentTarget.releasePointerCapture(event.pointerId);
    }
  }

  function onKeyDown(event: KeyboardEvent) {
    if (event.key === 'Escape') {
      event.stopPropagation();
      onClose();
    }
  }

  return (
    <div
      ref={windowRef}
      role="dialog"
      aria-label="Mini browser"
      data-mini-browser
      tabIndex={-1}
      onKeyDown={onKeyDown}
      className="fixed z-50 flex h-[min(640px,78dvh)] w-[min(960px,94vw)] min-h-72 min-w-80 resize flex-col overflow-hidden rounded-2xl border-2 border-cv-frame-line bg-cv-frame text-cv-ink shadow-2xl"
      style={
        position
          ? { left: position.x, top: position.y }
          : { left: '50%', top: '50%', transform: 'translate(-50%, -50%)' }
      }
    >
      {/* Title bar: the handle for moving the window. */}
      <div
        onPointerDown={startDrag}
        onPointerMove={drag}
        onPointerUp={endDrag}
        onPointerCancel={endDrag}
        className="flex cursor-grab touch-none items-center justify-between gap-3 border-b border-cv-line px-4 py-2 active:cursor-grabbing"
      >
        <p className="truncate text-sm font-extrabold">Mini browser · {host}</p>
        <button
          type="button"
          onClick={onClose}
          aria-label="Close"
          title="Close"
          className={ICON_BUTTON}
        >
          <CloseIcon />
        </button>
      </div>

      {/* Toolbar */}
      <div className="flex items-center gap-2 border-b border-cv-line px-3 py-2">
        <button
          type="button"
          onClick={() => dispatch({ type: 'back' })}
          disabled={state.index === 0}
          aria-label="Back"
          title="Back"
          className={ICON_BUTTON}
        >
          <BackIcon />
        </button>
        <button
          type="button"
          onClick={() => dispatch({ type: 'forward' })}
          disabled={state.index >= state.history.length - 1}
          aria-label="Forward"
          title="Forward"
          className={ICON_BUTTON}
        >
          <ForwardIcon />
        </button>
        <button
          type="button"
          onClick={() => dispatch({ type: 'reload' })}
          aria-label="Reload"
          title="Reload"
          className={ICON_BUTTON}
        >
          <ReloadIcon />
        </button>
        <AddressBar
          key={address}
          address={address}
          onGo={(next) => dispatch({ type: 'open', address: next })}
        />
        <a
          href={address}
          target="_blank"
          rel="noopener noreferrer"
          aria-label={`Open in new tab (${host})`}
          title="Open in new tab"
          className="grid size-8 shrink-0 place-items-center rounded-md bg-cv-accent text-cv-note-ink"
        >
          <NewTabIcon />
        </a>
      </div>

      {/* The page, or an explanation when the site is known to refuse being embedded. */}
      <div className={`relative min-h-0 flex-1 ${repo || blocked ? 'bg-cv-frame' : 'bg-white'}`}>
        {repo ? (
          <GithubPreview
            repo={repo}
            address={address}
            onOpen={(next) => dispatch({ type: 'open', address: next })}
          />
        ) : blocked ? (
          <div className="flex h-full flex-col items-center justify-center gap-4 bg-cv-frame p-8 text-center">
            <p className="text-xl font-extrabold">{host} can&apos;t be shown here</p>
            <p className="max-w-md text-cv-muted">
              Some websites don&apos;t allow their pages to be opened inside another site. Open it
              in a new tab instead.
            </p>
            <a
              href={address}
              target="_blank"
              rel="noopener noreferrer"
              className="rounded-md bg-cv-accent px-5 py-2 font-bold text-cv-note-ink"
            >
              Open {host} in a new tab
            </a>
          </div>
        ) : (
          <iframe
            // A new key = a fresh page: for a different address and for "Reload".
            key={`${address}#${state.reloads}`}
            src={address}
            title={`Preview of ${host}`}
            // The page may run scripts and forms, but gets no access to this site and can't
            // navigate the portfolio itself.
            sandbox="allow-scripts allow-same-origin allow-forms allow-popups allow-popups-to-escape-sandbox"
            referrerPolicy="strict-origin-when-cross-origin"
            loading="lazy"
            className="h-full w-full border-0"
          />
        )}
      </div>

      {!repo && !blocked && (
        <p className="border-t border-cv-line px-4 py-1.5 text-xs text-cv-muted">
          If the page stays blank, {host} doesn&apos;t allow being shown here. Use the new-tab
          button (top right).
        </p>
      )}
    </div>
  );
}
