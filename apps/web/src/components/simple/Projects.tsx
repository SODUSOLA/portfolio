'use client';

import type { Project } from '@portfolio/shared';
import { useCallback, useEffect, useId, useRef, useState, type KeyboardEvent } from 'react';
import { flushSync } from 'react-dom';
import { BAND, CONTAINER, HEADING } from './layout';
import { ProjectCard } from './ProjectCard';

/** Within this many pixels of an end counts as being there: scroll positions can be fractions. */
const SLACK = 2;

type Direction = -1 | 1;

const ARROWS: { direction: Direction; label: string; path: string }[] = [
  { direction: -1, label: 'Previous projects', path: 'M15 6l-6 6 6 6' },
  { direction: 1, label: 'Next projects', path: 'M9 6l6 6-6 6' },
];

/**
 * The projects section (Simple View amendment §D3): a horizontal scroller that can be opened out
 * into a grid. It is ONE list in both states, only laid out differently, so every project
 * is always in the page for readers, search engines and "find in page". Nothing scrolls by itself.
 */
export function Projects({ projects }: { projects: Project[] }) {
  const [showAll, setShowAll] = useState(false);
  const [ends, setEnds] = useState({ start: true, end: false });
  const scroller = useRef<HTMLDivElement>(null);
  const toggle = useRef<HTMLButtonElement>(null);
  const headingId = useId();
  const scrollerId = useId();

  /** Notes whether the scroller is at either end, to grey out the button that would do nothing. */
  const measure = useCallback(() => {
    const box = scroller.current;
    if (!box) return;
    const start = box.scrollLeft <= SLACK;
    const end = box.scrollLeft >= box.scrollWidth - box.clientWidth - SLACK;
    setEnds((was) => (was.start === start && was.end === end ? was : { start, end }));
  }, []);

  // An observer reports once as soon as it starts, so this also measures after the list or layout
  // changes, as well as on every resize.
  useEffect(() => {
    const box = scroller.current;
    if (!box || typeof ResizeObserver === 'undefined') return;
    const observer = new ResizeObserver(measure);
    observer.observe(box);
    return () => observer.disconnect();
  }, [measure, projects, showAll]);

  /** Moves by one card. CSS snapping settles it; CSS also decides whether the move is animated. */
  function move(direction: Direction) {
    const box = scroller.current;
    if (!box) return;
    const [first, second] = box.querySelectorAll<HTMLElement>('[data-card]');
    const step = first && second ? second.offsetLeft - first.offsetLeft : box.clientWidth;
    box.scrollBy({ left: direction * step });
  }

  function onKeyDown(event: KeyboardEvent<HTMLDivElement>) {
    // Only the scroller itself, and only bare arrows (Alt+Left must still mean "back").
    if (showAll || event.target !== event.currentTarget) return;
    if (event.altKey || event.ctrlKey || event.metaKey || event.shiftKey) return;
    if (event.key !== 'ArrowLeft' && event.key !== 'ArrowRight') return;
    event.preventDefault();
    move(event.key === 'ArrowRight' ? 1 : -1);
  }

  if (projects.length === 0) return null;

  return (
    <section id="projects" aria-labelledby={headingId} className={BAND}>
      <div className={CONTAINER}>
        <div className="flex min-h-11 items-center justify-between gap-4">
          <h2 id={headingId} className={HEADING}>
            Projects
          </h2>
          {!showAll && (
            <div className="flex gap-2">
              {ARROWS.map(({ direction, label, path }) => (
                <button
                  key={label}
                  type="button"
                  aria-label={label}
                  aria-controls={scrollerId}
                  // `aria-disabled`, not `disabled`: a button that disables itself drops the focus.
                  aria-disabled={direction === -1 ? ends.start : ends.end}
                  onClick={() => move(direction)}
                  className="grid size-11 place-items-center rounded-full border border-card-line bg-surface text-muted hover:text-ink aria-disabled:cursor-default aria-disabled:opacity-40 aria-disabled:hover:text-muted"
                >
                  <svg
                    aria-hidden="true"
                    viewBox="0 0 24 24"
                    fill="none"
                    stroke="currentColor"
                    strokeWidth="2"
                    strokeLinecap="round"
                    strokeLinejoin="round"
                    className="size-5"
                  >
                    <path d={path} />
                  </svg>
                </button>
              ))}
            </div>
          )}
        </div>

        {/* The padding leaves room for focus rings, which a scrolling box would otherwise clip. */}
        <div
          id={scrollerId}
          ref={scroller}
          {...(showAll ? {} : { role: 'group', 'aria-label': 'Project cards', tabIndex: 0 })}
          onKeyDown={onKeyDown}
          onScroll={measure}
          // `relative` keeps the cards' screen-reader text inside the box: without it, those
          // absolutely placed spans escape the clipping and widen the whole page.
          className={`relative -mx-1 mt-5 rounded-lg p-1 ${
            showAll
              ? ''
              : 'snap-x snap-mandatory scroll-px-1 overflow-x-auto motion-safe:scroll-smooth'
          }`}
        >
          <ul
            aria-labelledby={headingId}
            className={showAll ? 'grid gap-4 sm:grid-cols-2 lg:grid-cols-3' : 'flex gap-4'}
          >
            {projects.map((project) => (
              <li
                key={project.slug}
                data-card
                className={showAll ? 'min-w-0' : 'w-[85%] shrink-0 snap-start sm:w-80'}
              >
                <ProjectCard project={project} />
              </li>
            ))}
          </ul>
        </div>

        <div className="mt-4 text-center">
          <button
            ref={toggle}
            type="button"
            aria-expanded={showAll}
            aria-controls={scrollerId}
            onClick={() => {
              flushSync(() => setShowAll(!showAll));
              // Folding the grid away shortens the page, so keep this button in sight.
              if (showAll) toggle.current?.scrollIntoView?.({ block: 'nearest' });
            }}
            className="rounded px-3 py-2 text-accent underline-offset-4 hover:underline"
          >
            {showAll
              ? 'Show as a scroller'
              : `See all ${projects.length} ${projects.length === 1 ? 'project' : 'projects'}`}
          </button>
        </div>
      </div>
    </section>
  );
}
