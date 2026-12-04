import { act, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { leaveReleaseLink } from './release-link';
import { useViewPreference } from './view-preference';
import { ViewShell } from './ViewShell';

// The real canvas pulls in the site data provider; the shell test only cares WHICH view mounts.
vi.mock('@/components/canvas/CanvasView', () => ({
  default: () => <p>canvas view</p>,
}));

/** A controllable `window.matchMedia`: tests can "resize" by flipping `matches` and notifying. */
function mockViewport(initialWidth: number, initialHeight = 900) {
  let width = initialWidth;
  let height = initialHeight;
  const listeners = new Set<() => void>();
  window.matchMedia = ((query: string) => ({
    get matches() {
      const least = (side: string) =>
        Number(new RegExp(`min-${side}:\\s*(\\d+)px`).exec(query)?.[1] ?? 0);
      return width >= least('width') && height >= least('height');
    },
    media: query,
    addEventListener: (_: string, fn: () => void) => listeners.add(fn),
    removeEventListener: (_: string, fn: () => void) => listeners.delete(fn),
  })) as unknown as typeof window.matchMedia;
  return {
    resize(next: number, nextHeight = height) {
      width = next;
      height = nextHeight;
      act(() => listeners.forEach((notify) => notify()));
    },
  };
}

const renderShell = () =>
  render(
    <ViewShell>
      <p>simple view</p>
    </ViewShell>,
  );

describe('ViewShell', () => {
  beforeEach(() => vi.stubGlobal('matchMedia', undefined));
  afterEach(() => {
    vi.unstubAllGlobals();
    window.history.replaceState(null, '', '/');
    leaveReleaseLink();
  });

  const follow = (hash: string) => {
    act(() => {
      window.history.replaceState(null, '', `/${hash}`);
      window.dispatchEvent(new HashChangeEvent('hashchange'));
    });
  };

  it.each([
    ['a phone', 390, 844],
    ['a phone turned sideways', 844, 390],
    ['one pixel narrower than a tablet', 767, 1024],
  ])('shows the simple view on %s, with no switch button', async (_device, width, height) => {
    mockViewport(width, height);
    renderShell();
    expect(await screen.findByText('simple view')).toBeTruthy();
    expect(screen.queryByText('canvas view')).toBeNull();
    expect(screen.queryByRole('button')).toBeNull();
  });

  it.each([
    ['the smallest tablet width (inclusive)', 768, 1024],
    ['a desktop', 1440, 900],
    ['a phone asked for the desktop site', 980, 1743],
  ])('shows the canvas on %s', async (_device, width, height) => {
    mockViewport(width, height);
    renderShell();
    expect(await screen.findByText('canvas view')).toBeTruthy();
    expect(screen.queryByText('simple view')).toBeNull();
  });

  it('switches live when the window is resized across the breakpoint', async () => {
    const viewport = mockViewport(1400);
    renderShell();
    expect(await screen.findByText('canvas view')).toBeTruthy();

    viewport.resize(700);
    expect(await screen.findByText('simple view')).toBeTruthy();
    expect(screen.queryByText('canvas view')).toBeNull();

    viewport.resize(1400);
    expect(await screen.findByText('canvas view')).toBeTruthy();
  });

  it('the toggle drops to the simple view and the choice is remembered', async () => {
    mockViewport(1400);
    const { unmount } = renderShell();
    fireEvent.click(await screen.findByRole('button', { name: 'Switch to simple view' }));
    expect(screen.getByText('simple view')).toBeTruthy();
    expect(window.localStorage.getItem('portfolio:view')).toBe('simple');

    // A fresh visit on a desktop screen still starts in the simple view.
    unmount();
    renderShell();
    expect(await screen.findByText('simple view')).toBeTruthy();

    fireEvent.click(screen.getByRole('button', { name: 'Switch to canvas view' }));
    expect(await screen.findByText('canvas view')).toBeTruthy();
  });

  describe('a link to a changelog release', () => {
    it('shows the simple view on a desktop, without saving that as the choice', async () => {
      window.history.replaceState(null, '', '/#v2-0-0');
      mockViewport(1400);
      renderShell();
      expect(await screen.findByText('simple view')).toBeTruthy();
      expect(screen.queryByText('canvas view')).toBeNull();
      expect(screen.getByRole('button', { name: 'Switch to canvas view' })).toBeTruthy();
      expect(window.localStorage.getItem('portfolio:view')).toBeNull();
    });

    it('stays in the simple view when the visitor moves on to another section', async () => {
      window.history.replaceState(null, '', '/#v2-0-0');
      mockViewport(1400);
      renderShell();
      expect(await screen.findByText('simple view')).toBeTruthy();
      follow('#projects');
      expect(screen.getByText('simple view')).toBeTruthy();
    });

    it('also works when followed with the canvas already open', async () => {
      mockViewport(1400);
      renderShell();
      expect(await screen.findByText('canvas view')).toBeTruthy();
      follow('#v1-0-0');
      expect(await screen.findByText('simple view')).toBeTruthy();
    });

    it('gives way to the switch button, which also drops the release from the address', async () => {
      window.history.replaceState(null, '', '/?ref=x#v2-0-0');
      mockViewport(1400);
      renderShell();
      fireEvent.click(await screen.findByRole('button', { name: 'Switch to canvas view' }));
      expect(await screen.findByText('canvas view')).toBeTruthy();
      expect(window.location.hash).toBe('');
      expect(window.location.search).toBe('?ref=x');
    });

    it('gives way to a view chosen from inside the simple view', async () => {
      function ThreeDView() {
        const [, choose] = useViewPreference();
        return (
          <button type="button" onClick={() => choose('auto')}>
            3D view
          </button>
        );
      }
      window.history.replaceState(null, '', '/#v2-0-0');
      mockViewport(1400);
      render(
        <ViewShell>
          <ThreeDView />
        </ViewShell>,
      );
      fireEvent.click(await screen.findByRole('button', { name: '3D view' }));
      expect(await screen.findByText('canvas view')).toBeTruthy();
    });

    it('counts the unreleased entry as one too', async () => {
      window.history.replaceState(null, '', '/#unreleased');
      mockViewport(1400);
      renderShell();
      expect(await screen.findByText('simple view')).toBeTruthy();
    });

    it.each(['#projects', '#v2', '#version-2-0-0'])('is not what %s is', async (hash) => {
      window.history.replaceState(null, '', `/${hash}`);
      mockViewport(1400);
      renderShell();
      expect(await screen.findByText('canvas view')).toBeTruthy();
    });
  });

  it('a saved "simple" preference never affects mobile', async () => {
    window.localStorage.setItem('portfolio:view', 'simple');
    mockViewport(500);
    renderShell();
    expect(await screen.findByText('simple view')).toBeTruthy();
    expect(screen.queryByRole('button')).toBeNull();
  });
});
