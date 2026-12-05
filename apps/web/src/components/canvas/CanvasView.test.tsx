import type * as ReactFlowModule from '@xyflow/react';
import { act, fireEvent, render, screen, within } from '@testing-library/react';
import { afterEach, beforeAll, describe, expect, it, vi } from 'vitest';
import { SiteDataProvider } from '@/components/SiteDataProvider';
import { backendProject, dataProject, makeSiteData } from '@/test/fixtures';

// Replace only React Flow's camera: jsdom can't lay anything out, so we check WHAT the board asks
// the camera to do (the real flight was checked in a browser).
const fitBounds = vi.fn();
const setViewport = vi.fn();
// Where the camera "is" when the board asks (the real one is checked in a browser).
const viewport = { x: 40, y: -25, zoom: 0.6 };
const getViewport = vi.fn(() => viewport);
vi.mock('@xyflow/react', async (importOriginal) => {
  const real = await importOriginal<typeof ReactFlowModule>();
  return { ...real, useReactFlow: () => ({ fitBounds, setViewport, getViewport }) };
});

import CanvasView from './CanvasView';
import { buildBoard } from './layout';

beforeAll(() => {
  // React Flow expects these browser APIs, which jsdom doesn't have.
  vi.stubGlobal(
    'ResizeObserver',
    class {
      observe() {}
      unobserve() {}
      disconnect() {}
    },
  );
  vi.stubGlobal(
    'DOMMatrixReadOnly',
    class {
      m22 = 1;
    },
  );
});

afterEach(() => {
  fitBounds.mockClear();
  setViewport.mockClear();
});

function renderCanvas(data = makeSiteData()) {
  return render(
    <SiteDataProvider data={data}>
      <CanvasView />
    </SiteDataProvider>,
  );
}

const frame = (name: string) => screen.getByRole('region', { name });
const isDimmed = (el: HTMLElement) => el.getAttribute('data-dimmed') === 'true';

describe('<CanvasView>', () => {
  it('puts every section on the board, with the two CVs as sticky notes on the centre node', () => {
    renderCanvas();
    expect(screen.getByRole('heading', { level: 1, name: /Daniel/ })).toBeTruthy();
    for (const name of [
      backendProject.title,
      dataProject.title,
      'Experience',
      'Skills',
      'Achievements & Certifications',
      'Writing',
      'Guestbook',
      'Say hello',
    ]) {
      expect(frame(name), name).toBeTruthy();
    }
    const hero = frame('Daniel');
    expect(within(hero).getByRole('link', { name: /Download Backend CV/ })).toBeTruthy();
    expect(within(hero).getByRole('link', { name: /Download Data Science CV/ })).toBeTruthy();
  });

  it('dims nothing under "All"', () => {
    const { container } = renderCanvas();
    expect(container.querySelectorAll('[data-dimmed="true"]')).toHaveLength(0);
  });

  it('dims what is off-track but keeps all of it on the board (nothing is removed)', () => {
    renderCanvas();
    fireEvent.click(screen.getByRole('button', { name: 'Backend' }));

    expect(isDimmed(frame(dataProject.title))).toBe(true);
    expect(isDimmed(frame(backendProject.title))).toBe(false);
    // Items inside shared frames are dimmed one by one.
    const experience = frame('Experience');
    expect(isDimmed(within(experience).getByText('Data Analyst').closest('.cv-note')!)).toBe(true);
    expect(isDimmed(within(experience).getByText('Backend Engineer').closest('.cv-note')!)).toBe(
      false,
    );
    // Dimmed content is still in the page, readable and linkable (also for crawlers and readers).
    expect(within(experience).getByText('Analysed things')).toBeTruthy();
    // Untagged frames never dim.
    expect(isDimmed(frame('Guestbook'))).toBe(false);
  });

  it('changes the hero tagline with the track and marks the matching button pressed', () => {
    renderCanvas();
    expect(screen.getByTestId('canvas-tagline').textContent).toBe('Combined tagline');
    fireEvent.click(screen.getByRole('button', { name: 'Data Science' }));
    expect(screen.getByTestId('canvas-tagline').textContent).toBe('Data tagline');
    expect(screen.getByRole('button', { name: 'Data Science' }).getAttribute('aria-pressed')).toBe(
      'true',
    );
    expect(screen.getByRole('button', { name: 'All' }).getAttribute('aria-pressed')).toBe('false');
  });

  it("flies the camera to the chosen track's projects when the track changes, and home for All", () => {
    const board = buildBoard({ projects: makeSiteData().projects });
    renderCanvas();
    expect(fitBounds).not.toHaveBeenCalled(); // opening the board doesn't fly anywhere by itself

    fireEvent.click(screen.getByRole('button', { name: 'Data Science' }));
    expect(fitBounds).toHaveBeenLastCalledWith(
      board.clusters.data,
      expect.objectContaining({ duration: expect.any(Number) }),
    );

    fireEvent.click(screen.getByRole('button', { name: 'All' }));
    expect(fitBounds).toHaveBeenLastCalledWith(board.home, expect.anything());
  });

  it('flies to a frame when clicked, and back to the view it left (not home) when clicked again', () => {
    const board = buildBoard({ projects: makeSiteData().projects });
    renderCanvas();
    const title = screen.getByRole('button', { name: `Zoom to ${backendProject.title}` });

    fireEvent.click(title);
    expect(fitBounds).toHaveBeenLastCalledWith(
      board.rects[`project-${backendProject.slug}`],
      expect.anything(),
    );
    fireEvent.click(title);
    expect(setViewport).toHaveBeenLastCalledWith(viewport, expect.anything());
    expect(fitBounds).toHaveBeenCalledTimes(1); // no flight home
  });

  it('remembers the view from BEFORE the first frame, even after moving frame to frame', () => {
    renderCanvas();
    const first = screen.getByRole('button', { name: `Zoom to ${backendProject.title}` });
    const second = screen.getByRole('button', { name: `Zoom to ${dataProject.title}` });
    fireEvent.click(first);
    getViewport.mockReturnValue({ x: 999, y: 999, zoom: 1.5 }); // the camera is now zoomed in
    fireEvent.click(second);
    fireEvent.click(second);
    expect(setViewport).toHaveBeenLastCalledWith(viewport, expect.anything());
    getViewport.mockReturnValue(viewport);
  });

  it('Esc backs out of a focused frame to the earlier view, and goes home otherwise', () => {
    const board = buildBoard({ projects: makeSiteData().projects });
    const { container } = renderCanvas();
    const title = screen.getByRole('button', { name: `Zoom to ${backendProject.title}` });
    const board_ = container.firstElementChild!.firstElementChild!;

    fireEvent.click(title);
    fireEvent.keyDown(board_, { key: 'Escape' });
    expect(setViewport).toHaveBeenLastCalledWith(viewport, expect.anything());

    fireEvent.keyDown(board_, { key: 'Escape' }); // nothing focused now
    expect(fitBounds).toHaveBeenLastCalledWith(board.home, expect.anything());
  });

  it('"Reset view" and picking a track go to their own place and forget the earlier view', () => {
    const board = buildBoard({ projects: makeSiteData().projects });
    renderCanvas();
    const title = screen.getByRole('button', { name: `Zoom to ${backendProject.title}` });
    fireEvent.click(title);
    fireEvent.click(screen.getByRole('button', { name: 'Reset view' }));
    expect(fitBounds).toHaveBeenLastCalledWith(board.home, expect.anything());
    // Focusing again now remembers a fresh view rather than the stale one.
    fireEvent.click(title);
    fireEvent.click(title);
    expect(setViewport).toHaveBeenCalledTimes(1);
  });

  it('typing or clicking in the guestbook form does not move the camera', () => {
    renderCanvas();
    const book = frame('Guestbook');
    fireEvent.click(screen.getByRole('button', { name: 'Zoom to Guestbook' }));
    fitBounds.mockClear();
    setViewport.mockClear();

    fireEvent.click(within(book).getByLabelText('Your name'));
    fireEvent.click(within(book).getByLabelText(/^Message/));
    fireEvent.click(within(book).getByRole('heading', { name: 'Leave a note' }));
    expect(fitBounds).not.toHaveBeenCalled();
    expect(setViewport).not.toHaveBeenCalled(); // and it stays zoomed on the guestbook
  });

  it('does not treat a click on a link inside a frame as "zoom to this frame"', () => {
    renderCanvas();
    fireEvent.click(within(frame(backendProject.title)).getByRole('link', { name: /GitHub/ }));
    expect(fitBounds).not.toHaveBeenCalled();
  });

  it('shows guestbook entries as plain text (markup is not run)', () => {
    renderCanvas();
    const book = frame('Guestbook');
    expect(within(book).getByText(/Lovely site <b>hi<\/b>/)).toBeTruthy();
    expect(book.querySelector('b')).toBeNull();
  });

  it('has its own note when there are no guestbook entries or posts yet', () => {
    renderCanvas(makeSiteData({ guestbook: [], posts: [] }));
    expect(within(frame('Guestbook')).getByText(/No notes yet/)).toBeTruthy();
    expect(within(frame('Writing')).getByText(/Posts are on the way/)).toBeTruthy();
  });

  it('lets visitors sign the guestbook right on the board, without moving the frame', () => {
    renderCanvas();
    const book = frame('Guestbook');
    const submit = within(book).getByRole('button', { name: 'Sign the guestbook' });
    expect(within(book).getByLabelText('Your name')).toBeTruthy();
    expect(within(book).getByLabelText(/^Message/)).toBeTruthy();
    // Typing and selecting text inside the form must not drag the frame or pan the board.
    const wrapper = submit.closest('.nodrag');
    expect(wrapper?.classList.contains('nopan')).toBe(true);
    expect(wrapper?.classList.contains('nowheel')).toBe(true);
    expect(screen.queryByText(/Switch to the simple view/)).toBeNull();
  });

  describe('certificate preview', () => {
    const thumb = () => screen.getAllByRole('button', { name: /Preview the full/ })[0]!;
    const preview = () => screen.queryByTestId('certificate-preview');

    it('shows the whole certificate on hover and removes it when the pointer leaves', () => {
      renderCanvas();
      expect(preview()).toBeNull();
      fireEvent.mouseEnter(thumb());
      const open = preview()!;
      expect(open).toBeTruthy();
      // It is drawn on the page (not inside the clipped frame) and never takes the pointer.
      expect(open.parentElement).toBe(document.body);
      expect(open.className).toContain('pointer-events-none');
      expect(open.querySelector('img')?.getAttribute('src')).toBe('/certificates/x.png');
      fireEvent.mouseLeave(thumb());
      expect(preview()).toBeNull();
    });

    it('also opens with the keyboard (focus) and a tap, and closes on blur', () => {
      renderCanvas();
      fireEvent.focus(thumb());
      expect(preview()).toBeTruthy();
      fireEvent.blur(thumb());
      expect(preview()).toBeNull();
      fireEvent.click(thumb());
      expect(preview()).toBeTruthy();
      fireEvent.click(thumb());
      expect(preview()).toBeNull();
    });

    it('does not fly the camera when the thumbnail is clicked', () => {
      renderCanvas();
      fireEvent.click(thumb());
      expect(fitBounds).not.toHaveBeenCalled();
    });
  });

  it("has the order ticket as the Kitchen's main content, with the games on the side", () => {
    renderCanvas();
    const kitchen = frame('The Kitchen');
    const placeOrder = within(kitchen).getByRole('button', { name: 'Place order' });
    // It sits in a column that scrolls, so a long ticket can never hide it below the frame.
    expect(within(kitchen).getByTestId('order-column').contains(placeOrder)).toBe(true);
    expect(within(kitchen).getByTestId('order-column').className).toContain('overflow-y-auto');
    const aside = within(kitchen).getByRole('complementary', { name: 'While you wait' });
    expect(within(aside).getByRole('region', { name: 'Memory match' })).toBeTruthy();
    expect(within(aside).getByRole('region', { name: 'Tic-tac-toe' })).toBeTruthy();
    // The chef waits beside the form, idle until someone starts typing.
    expect(within(kitchen).getByTestId('chef-avatar').getAttribute('data-state')).toBe('idle');
    fireEvent.change(within(kitchen).getByLabelText('Your name'), { target: { value: 'Ada' } });
    expect(within(kitchen).getByTestId('chef-avatar').getAttribute('data-state')).toBe('chopping');
    // The order ticket is not inside the games corner.
    expect(within(aside).queryByRole('button', { name: 'Place order' })).toBeNull();
  });

  it('typing in the order form does not move the camera', () => {
    renderCanvas();
    const kitchen = frame('The Kitchen');
    fireEvent.click(screen.getByRole('button', { name: 'Zoom to The Kitchen' }));
    fitBounds.mockClear();
    setViewport.mockClear();

    fireEvent.click(within(kitchen).getByLabelText('Your name'));
    fireEvent.click(within(kitchen).getByLabelText('A web app'));
    fireEvent.click(within(kitchen).getByRole('heading', { name: 'Your order' }));
    expect(fitBounds).not.toHaveBeenCalled();
    expect(setViewport).not.toHaveBeenCalled();
  });

  it('has no floating "collaborator" cursors', () => {
    renderCanvas();
    expect(screen.queryByTestId('cursors')).toBeNull();
    expect(screen.queryByText(/Recruiter viewing/)).toBeNull();
  });

  it('lets visitors drag frames, but not the notes inside them, and can put everything back', () => {
    const { container } = renderCanvas();
    expect(screen.getByRole('button', { name: 'Reset layout' })).toBeTruthy();
    // React Flow ignores drags that start on an element with the `nodrag` class.
    const notes = container.querySelectorAll('.cv-note');
    expect(notes.length).toBeGreaterThan(0);
    for (const note of notes) expect(note.classList.contains('nodrag')).toBe(true);
    // The frames themselves are not marked: grabbing the frame moves the whole frame.
    for (const frame of container.querySelectorAll('.cv-frame')) {
      expect(frame.classList.contains('nodrag')).toBe(false);
    }
  });

  it('flies instantly (duration 0) for visitors who prefer reduced motion', () => {
    const original = window.matchMedia;
    window.matchMedia = ((query: string) => ({
      matches: query.includes('prefers-reduced-motion'),
      media: query,
      addEventListener: () => {},
      removeEventListener: () => {},
    })) as unknown as typeof window.matchMedia;
    try {
      renderCanvas();
      act(() => {
        fireEvent.click(screen.getByRole('button', { name: 'Backend' }));
      });
      expect(fitBounds).toHaveBeenLastCalledWith(
        expect.anything(),
        expect.objectContaining({ duration: 0 }),
      );
    } finally {
      window.matchMedia = original;
    }
  });
});
