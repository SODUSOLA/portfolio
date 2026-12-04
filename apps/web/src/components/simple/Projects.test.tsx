import type { Project } from '@portfolio/shared';
import { act, fireEvent, render, screen, within } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { backendProject, dataProject } from '@/test/fixtures';
import { Projects } from './Projects';

const make = (slug: string, extra: Partial<Project> = {}): Project => ({
  ...backendProject,
  slug,
  title: slug,
  links: {},
  ...extra,
});

const projects: Project[] = [
  make('plain'),
  make('second', { featured: true, featuredOrder: { backend: 2 } }),
  make('first', { featured: true, featuredOrder: { backend: 1 } }),
  dataProject,
];

const renderProjects = (list: Project[] = projects) => render(<Projects projects={list} />);

const section = () => screen.getByRole('region', { name: 'Projects' });
const titles = () =>
  within(section())
    .getAllByRole('heading', { level: 3 })
    .map((heading) => heading.textContent);
const scroller = () => screen.getByRole('group', { name: 'Project cards' });
const button = (name: string | RegExp) => screen.getByRole('button', { name });

/**
 * jsdom does no layout, so give the scroller a size: cards 300px apart in a 600px box over 1200px
 * of content. `scrollBy` moves it and reports it, as a browser would.
 */
function layOut(box: HTMLElement) {
  let left = 0;
  const scrollBy = vi.fn((options: ScrollToOptions) => {
    left = Math.min(600, Math.max(0, left + (options.left ?? 0)));
    fireEvent.scroll(box);
  });
  Object.defineProperties(box, {
    clientWidth: { configurable: true, get: () => 600 },
    scrollWidth: { configurable: true, get: () => 1200 },
    scrollLeft: {
      configurable: true,
      get: () => left,
      set: (value: number) => void (left = value),
    },
    scrollBy: { configurable: true, value: scrollBy },
  });
  box.querySelectorAll('[data-card]').forEach((card, index) => {
    Object.defineProperty(card, 'offsetLeft', { configurable: true, get: () => index * 300 });
  });
  act(() => void fireEvent.scroll(box));
  return { scrollBy, position: () => left };
}

afterEach(() => vi.unstubAllGlobals());

describe('project cards', () => {
  it('show the title, stack tags, summary and links', () => {
    renderProjects([backendProject]);
    const card = screen.getByRole('article', { name: 'API Thing' });
    // The title goes to the live site when there is one.
    expect(within(card).getByRole('link', { name: 'API Thing' }).getAttribute('href')).toBe(
      backendProject.links.live,
    );
    const stack = within(card).getByRole('list', { name: 'Stack' });
    expect(
      within(stack)
        .getAllByRole('listitem')
        .map((item) => item.textContent),
    ).toEqual(['Node.js', 'PostgreSQL']);
    expect(within(card).getByText('A backend project')).toBeTruthy();
    const github = within(card).getByRole('link', { name: /^GitHub\s*\(API Thing\)$/ });
    expect(github.getAttribute('href')).toBe(backendProject.links.github);
    expect(github.getAttribute('rel')).toBe('noopener noreferrer');
    expect(within(card).getByRole('link', { name: /^Live\s*\(API Thing\)$/ })).toBeTruthy();
    // The longer story stays on the canvas.
    expect(within(card).queryByText(backendProject.problem)).toBeNull();
    expect(within(card).queryByText(backendProject.outcome)).toBeNull();
  });

  it('have no link row without links', () => {
    renderProjects([dataProject]);
    expect(within(section()).queryByRole('link')).toBeNull();
  });
});

describe('which projects', () => {
  it('shows all of them in file order, even with a track saved by the canvas', () => {
    window.localStorage.setItem('portfolio:track', 'data');
    renderProjects();
    expect(titles()).toEqual(['plain', 'second', 'first', 'Data Thing']);
    expect(button('See all 4 projects')).toBeTruthy();
  });

  it('counts one project in the singular', () => {
    renderProjects([backendProject]);
    expect(button('See all 1 project')).toBeTruthy();
  });

  it('is left out altogether when there are none', () => {
    renderProjects([]);
    expect(screen.queryByRole('region', { name: 'Projects' })).toBeNull();
  });
});

describe('scroller', () => {
  it('can take the keyboard focus', () => {
    renderProjects();
    expect(scroller().tabIndex).toBe(0);
    scroller().focus();
    expect(document.activeElement).toBe(scroller());
    expect(scroller().className).toContain('snap-x');
    // Contains the cards' hidden link text, which would otherwise widen the page.
    expect(scroller().className.split(' ')).toContain('relative');
  });

  it('moves one card per arrow key', () => {
    renderProjects();
    const layout = layOut(scroller());
    expect(fireEvent.keyDown(scroller(), { key: 'ArrowRight' })).toBe(false); // handled
    expect(layout.scrollBy).toHaveBeenLastCalledWith({ left: 300 });
    fireEvent.keyDown(scroller(), { key: 'ArrowLeft' });
    expect(layout.scrollBy).toHaveBeenLastCalledWith({ left: -300 });
    expect(layout.position()).toBe(0);
  });

  it('leaves other keys, modified arrows and arrows on a link alone', () => {
    renderProjects([backendProject, dataProject]);
    const layout = layOut(scroller());
    expect(fireEvent.keyDown(scroller(), { key: 'ArrowDown' })).toBe(true);
    expect(fireEvent.keyDown(scroller(), { key: 'ArrowLeft', altKey: true })).toBe(true);
    const link = screen.getByRole('link', { name: /^GitHub\s*\(API Thing\)$/ });
    expect(fireEvent.keyDown(link, { key: 'ArrowRight' })).toBe(true);
    expect(layout.scrollBy).not.toHaveBeenCalled();
  });

  it('has previous and next buttons, greyed out at the ends but still focusable', () => {
    renderProjects();
    const layout = layOut(scroller());
    const previous = button('Previous projects') as HTMLButtonElement;
    const next = button('Next projects') as HTMLButtonElement;
    expect(previous.getAttribute('aria-disabled')).toBe('true');
    expect(next.getAttribute('aria-disabled')).toBe('false');

    fireEvent.click(next);
    expect(previous.getAttribute('aria-disabled')).toBe('false');
    fireEvent.click(next);
    expect(layout.position()).toBe(600);
    expect(next.getAttribute('aria-disabled')).toBe('true');
    expect(next.disabled).toBe(false);

    fireEvent.click(previous);
    expect(layout.position()).toBe(300);
    expect(next.getAttribute('aria-disabled')).toBe('false');
  });

  it('measures when the box is observed, and never scrolls by itself', () => {
    vi.useFakeTimers();
    let report = () => {};
    vi.stubGlobal(
      'ResizeObserver',
      class {
        constructor(callback: () => void) {
          report = callback;
        }
        observe() {}
        disconnect() {}
      },
    );
    renderProjects();
    const layout = layOut(scroller());
    act(() => report());
    act(() => void vi.advanceTimersByTime(60_000));
    expect(layout.scrollBy).not.toHaveBeenCalled();
    expect(button('Next projects').getAttribute('aria-disabled')).toBe('false');
    vi.useRealTimers();
  });
});

describe('"See all" grid', () => {
  it('lays the same list out as a grid and back, with no copy and no new page', () => {
    renderProjects();
    const list = () => within(section()).getByRole('list', { name: 'Projects' });
    const before = list();
    const toggle = button('See all 4 projects');
    expect(toggle.getAttribute('aria-expanded')).toBe('false');
    expect(titles()).toHaveLength(4); // everything is in the page before it is opened out

    fireEvent.click(toggle);
    expect(list()).toBe(before);
    expect(list().className).toContain('grid');
    expect(titles()).toHaveLength(4);
    expect(toggle.getAttribute('aria-expanded')).toBe('true');
    expect(toggle.textContent).toBe('Show as a scroller');
    expect(screen.queryByRole('group', { name: 'Project cards' })).toBeNull();
    expect(screen.queryByRole('button', { name: 'Next projects' })).toBeNull();

    const scrollIntoView = vi.fn();
    toggle.scrollIntoView = scrollIntoView;
    fireEvent.click(toggle);
    expect(toggle.textContent).toBe('See all 4 projects');
    expect(scroller()).toBeTruthy();
    expect(scrollIntoView).toHaveBeenCalledWith({ block: 'nearest' });
  });
});
