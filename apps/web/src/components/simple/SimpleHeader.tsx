'use client';

import type { Profile } from '@portfolio/shared';
import { useRef, useState, type KeyboardEvent } from 'react';
import { useViewPreference } from '@/components/shell/view-preference';
import { ThemeToggle } from '@/components/theme/ThemeToggle';
import { ResumeMenu } from './ResumeMenu';

export const SECTION_LINKS = [
  { id: 'projects', text: 'Projects' },
  { id: 'experience', text: 'Experience' },
  { id: 'writing', text: 'Writing' },
  { id: 'followalongs', text: 'Follow-alongs' },
  { id: 'changelog', text: 'Changelog' },
  { id: 'guestbook', text: 'Guestbook' },
  { id: 'contact', text: 'Contact' },
] as const;

export type SectionId = (typeof SECTION_LINKS)[number]['id'];

/**
 * The sticky header (Simple View amendment §D1), laid out after ouimet.info: one bar the full width
 * of the page, the name on the left and everything else on the right. Below 1152px the section
 * links, the CVs, the theme control and "3D view" fold into a menu.
 *
 * Each control exists once. The order in the HTML is the order on screen at both sizes, so Tab
 * moves the way the eye does.
 */
export function SimpleHeader({
  name,
  resumes,
  empty = [],
}: {
  name: string;
  resumes: Profile['resumes'];
  /** Sections with nothing in them, which are not on the page and so get no link. */
  empty?: readonly SectionId[];
}) {
  const [menuOpen, setMenuOpen] = useState(false);
  const menuButton = useRef<HTMLButtonElement>(null);
  const [, setView] = useViewPreference();

  function onKeyDown(event: KeyboardEvent) {
    if (event.key !== 'Escape' || !menuOpen) return;
    setMenuOpen(false);
    menuButton.current?.focus();
  }

  return (
    <header onKeyDown={onKeyDown} className="sticky top-0 z-40 border-b border-line bg-page">
      <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-2 px-3 py-2">
        <a href="#top" className="rounded py-2 text-lg bar:text-base xl:text-xl">
          {name}
        </a>
        <button
          ref={menuButton}
          type="button"
          aria-expanded={menuOpen}
          aria-controls="simple-menu"
          onClick={() => {
            // Safari does not focus a clicked button, and Escape is only heard from inside.
            menuButton.current?.focus();
            setMenuOpen((was) => !was);
          }}
          className="rounded-md border border-card-line px-3 py-1.5 text-muted bar:hidden"
        >
          Menu
        </button>

        <div
          id="simple-menu"
          // The padding leaves room for focus rings, which a scrolling box would otherwise cut off.
          className={`${menuOpen ? 'block' : 'hidden'} max-h-[65vh] w-full overflow-y-auto p-1 bar:ml-auto bar:flex bar:max-h-none bar:w-auto bar:items-center bar:gap-3 bar:overflow-visible bar:p-0`}
        >
          <nav aria-label="Sections" className="text-muted bar:text-sm xl:text-base">
            <ul className="flex flex-col bar:flex-row bar:items-center">
              {SECTION_LINKS.filter(({ id }) => !empty.includes(id)).map(({ id, text }) => (
                <li key={id}>
                  <a
                    href={`#${id}`}
                    onClick={() => setMenuOpen(false)}
                    className="block rounded px-2 py-2 hover:text-ink bar:px-1.5 xl:px-2"
                  >
                    {text}
                  </a>
                </li>
              ))}
              <li>
                <ResumeMenu label="Resume" resumes={resumes} variant="nav" />
              </li>
            </ul>
          </nav>
          <div className="px-2 py-2 bar:p-0 bar:max-xl:[&_button]:px-2">
            <ThemeToggle />
          </div>
          {/* Only where the 3D canvas exists. It undoes "Switch to simple view". */}
          <button
            type="button"
            onClick={() => setView('auto')}
            className="hidden rounded px-2 py-2 text-sm whitespace-nowrap text-accent hover:underline canvas-capable:block"
          >
            3D view
          </button>
        </div>
      </div>
    </header>
  );
}
