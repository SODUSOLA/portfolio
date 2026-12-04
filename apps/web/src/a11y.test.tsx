import type * as ReactFlowModule from '@xyflow/react';
import { fireEvent, render, screen } from '@testing-library/react';
import { beforeAll, describe, expect, it, vi } from 'vitest';
import CanvasView from '@/components/canvas/CanvasView';
import { SiteDataProvider } from '@/components/SiteDataProvider';
import { SimpleView } from '@/components/simple/SimpleView';
import { followAlong, makeSiteData, profile, releases } from '@/test/fixtures';
import { axeViolations } from '@/test/axe';
import ErrorPage from './app/error';
import GlobalError from './app/global-error';
import NotFound from './app/not-found';

// jsdom has no layout, so React Flow's real camera would fly to a 0x0 viewport and loop; replace
// just the camera (the canvas tests do the same and check what it is asked to do).
vi.mock('@xyflow/react', async (importOriginal) => {
  const real = await importOriginal<typeof ReactFlowModule>();
  return {
    ...real,
    useReactFlow: () => ({
      fitBounds: vi.fn(),
      setViewport: vi.fn(),
      getViewport: () => ({ x: 0, y: 0, zoom: 1 }),
    }),
  };
});

// jsdom lacks the browser APIs React Flow needs (same stubs as the canvas tests).
beforeAll(() => {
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

const withData = (ui: React.ReactNode) => (
  <SiteDataProvider data={makeSiteData()}>{ui}</SiteDataProvider>
);

const simpleView = (
  <SimpleView
    profile={profile}
    projects={makeSiteData().projects}
    experience={makeSiteData().experience}
    skills={makeSiteData().skills}
    certifications={makeSiteData().certifications}
    posts={makeSiteData().posts}
    followalongs={[followAlong]}
    changelog={releases}
    guestbook={makeSiteData().guestbook}
  />
);

describe('accessibility (axe)', () => {
  it('the simple view has no structural violations', async () => {
    const { container } = render(simpleView);
    expect(await axeViolations(container)).toEqual([]);
  });

  it('the simple view stays clean with its menus open', async () => {
    const { container } = render(simpleView);
    fireEvent.click(screen.getByRole('button', { name: 'Menu' }));
    fireEvent.click(screen.getByRole('button', { name: /Resume/ }));
    fireEvent.click(screen.getByRole('button', { name: /Download CV/ }));
    expect(await axeViolations(container)).toEqual([]);
    // And with the projects opened out into the grid.
    fireEvent.click(screen.getByRole('button', { name: /See all/ }));
    expect(await axeViolations(container)).toEqual([]);
    // And with a certificate open in its dialog.
    fireEvent.click(screen.getByRole('button', { name: /View the full/ }));
    expect(await axeViolations(container)).toEqual([]);
  });

  it('the canvas has no structural violations', async () => {
    const { container } = render(withData(<CanvasView />));
    expect(await axeViolations(container)).toEqual([]);
  });

  it('the error, 404 and global error pages have none either', async () => {
    for (const ui of [
      <ErrorPage key="e" error={new Error('x')} reset={() => {}} />,
      <NotFound key="n" />,
    ]) {
      const { container, unmount } = render(ui);
      expect(await axeViolations(container)).toEqual([]);
      unmount();
    }
    const { container } = render(<GlobalError error={new Error('x')} reset={() => {}} />);
    expect(await axeViolations(container)).toEqual([]);
  });
});

describe('label in name (WCAG 2.5.3)', () => {
  // Voice-control users say what they SEE ("click Backend CV"), so the accessible name has to
  // contain the visible text. A real browser audit caught the CV links breaking this.
  it.each([
    // The simple view offers both CVs twice: in the header's Resume menu and in the hero.
    ['simple view', simpleView, 4],
    ['canvas', <CanvasView key="c" />, 2],
  ])('every CV download link in the %s is named after its visible text', (_view, ui, count) => {
    const { container } = render(withData(ui));
    const links = [...container.querySelectorAll<HTMLAnchorElement>('a[download]')];
    expect(links).toHaveLength(count);
    for (const link of links) {
      const visible = (link.textContent ?? '').trim();
      // With no label of its own, a link is named by what it shows.
      expect(link.getAttribute('aria-label') ?? visible).toContain(visible);
    }
  });
});

describe('canvas controls', () => {
  it('names every Zoom button after the text you can see on it', () => {
    render(withData(<CanvasView />));
    const buttons = screen.getAllByRole('button', { name: /^Zoom to / });
    expect(buttons.length).toBeGreaterThan(5);
    for (const button of buttons) {
      // Visible text = what a sighted user reads, so skip anything decorative (aria-hidden).
      const clone = button.cloneNode(true) as HTMLElement;
      clone.querySelectorAll('[aria-hidden]').forEach((el) => el.remove());
      const visible = (clone.textContent ?? '').trim();
      expect(button.getAttribute('aria-label'), visible).toContain(visible);
    }
  });

  it('stays clean once a track is selected and things are dimmed', async () => {
    const { container } = render(withData(<CanvasView />));
    fireEvent.click(screen.getByRole('button', { name: 'Backend' }));
    expect(await axeViolations(container)).toEqual([]);
  });
});

describe('error pages', () => {
  it('"Try again" calls reset, and the error is logged', () => {
    const reset = vi.fn();
    const log = vi.spyOn(console, 'error').mockImplementation(() => {});
    const error = new Error('API down');
    render(<ErrorPage error={error} reset={reset} />);
    fireEvent.click(screen.getByRole('button', { name: 'Try again' }));
    expect(reset).toHaveBeenCalledOnce();
    expect(log).toHaveBeenCalledWith(error);
    log.mockRestore();
  });

  it('the 404 page links home', () => {
    render(<NotFound />);
    expect(screen.getByRole('link', { name: 'Back to the portfolio' }).getAttribute('href')).toBe(
      '/',
    );
  });
});
