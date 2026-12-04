'use client';

import type { Profile } from '@portfolio/shared';
import { useEffect, useId, useRef, useState, type KeyboardEvent, type PointerEvent } from 'react';
import { RESUME_LINKS } from '@/lib/track-copy';

const STYLES = {
  /** In the header, among the section links. */
  nav: {
    button: 'flex w-full items-center gap-1.5 rounded px-2 py-2 hover:text-ink bar:px-1.5 xl:px-2',
    list: 'pl-4 bar:absolute bar:right-0 bar:top-full bar:z-10 bar:w-60 bar:rounded-md bar:border bar:border-card-line bar:bg-surface bar:py-1 bar:pl-0',
  },
  /** On its own in the hero, drawn like the card buttons. */
  button: {
    button:
      'flex items-center gap-2 rounded-md border border-ink px-4 py-2 hover:bg-ink hover:text-surface',
    list: 'absolute left-1/2 top-full z-10 w-60 -translate-x-1/2 rounded-md border border-card-line bg-surface py-1',
  },
};

/** A page with a folded corner. Decoration: the button's text names it. */
function PdfIcon() {
  return (
    <svg
      aria-hidden="true"
      focusable="false"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.7"
      strokeLinejoin="round"
      className="size-5"
    >
      <path d="M6 2h8l5 5v15H6ZM14 2v5h5" />
      <text x="12.5" y="17.5" textAnchor="middle" fontSize="5.5" fill="currentColor" stroke="none">
        PDF
      </text>
    </svg>
  );
}

/**
 * A CV drop-down: the two downloads under one button. It opens when a mouse comes over it, and also
 * on click, tap, Enter or Space, since touch screens and keyboards cannot hover. Tab walks through
 * the links like any others. Escape closes it and returns to the button; so does moving the mouse
 * away, or clicking or tabbing anywhere else.
 */
export function ResumeMenu({
  label,
  resumes,
  variant,
}: {
  label: string;
  resumes: Profile['resumes'];
  variant: keyof typeof STYLES;
}) {
  const [open, setOpen] = useState(false);
  const hovered = useRef(false);
  const root = useRef<HTMLDivElement>(null);
  const button = useRef<HTMLButtonElement>(null);
  const listId = useId();
  const style = STYLES[variant];

  useEffect(() => {
    if (!open) return;
    const closeIfOutside = (event: Event) => {
      if (!root.current?.contains(event.target as Node)) setOpen(false);
    };
    document.addEventListener('pointerdown', closeIfOutside);
    document.addEventListener('focusin', closeIfOutside);
    return () => {
      document.removeEventListener('pointerdown', closeIfOutside);
      document.removeEventListener('focusin', closeIfOutside);
    };
  }, [open]);

  function onKeyDown(event: KeyboardEvent) {
    if (event.key !== 'Escape' || !open) return;
    event.stopPropagation(); // close this list only, not the menu around it
    setOpen(false);
    button.current?.focus();
  }

  /** Only a mouse hovers. A finger also "enters" as it taps, and must be left to the click. */
  function hover(over: boolean, event: PointerEvent) {
    if (event.pointerType !== 'mouse') return;
    hovered.current = over;
    setOpen(over);
  }

  return (
    <div
      ref={root}
      onKeyDown={onKeyDown}
      onPointerEnter={(event) => hover(true, event)}
      onPointerLeave={(event) => hover(false, event)}
      className="relative"
    >
      <button
        ref={button}
        type="button"
        aria-expanded={open}
        aria-controls={listId}
        onClick={() => {
          // Safari does not focus a clicked button, and Escape is only heard from inside.
          button.current?.focus();
          // Under a mouse it is already open from the hover, so a click must not shut it.
          setOpen((was) => hovered.current || !was);
        }}
        className={style.button}
      >
        {variant === 'nav' && <PdfIcon />}
        {label}
        <span aria-hidden="true" className="text-xs">
          {open ? '▴' : '▾'}
        </span>
      </button>
      {/* Hidden, not removed: a link taken out of the page while being clicked does nothing. It
          touches the button, so the mouse can travel down to it without leaving. */}
      <ul id={listId} hidden={!open} className={style.list}>
        {RESUME_LINKS.map(({ key, text }) => (
          <li key={key}>
            <a
              href={resumes[key].url}
              download
              title={resumes[key].label}
              onClick={() => setOpen(false)}
              className="block px-4 py-2 text-left whitespace-nowrap text-ink hover:bg-page"
            >
              Download {text}
            </a>
          </li>
        ))}
      </ul>
    </div>
  );
}
