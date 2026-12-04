import { act, fireEvent, render, screen } from '@testing-library/react';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { SiteDataProvider } from '@/components/SiteDataProvider';
import { axeViolations } from '@/test/axe';
import { makeSiteData, profile } from '@/test/fixtures';
import { Welcome } from './Welcome';

// The real 3D canvas needs WebGL (and downloads Three.js); here it is a stand-in that hands the
// test its callbacks, so "ready" and "no WebGL" can be acted out.
const scene = vi.hoisted(() => ({
  props: {} as {
    lines?: string[];
    onReady?: () => void;
    onNameReady?: () => void;
    onFishReady?: () => void;
    onUnavailable?: () => void;
    fish?: Array<{ name: string; type: string; count: number }>;
  },
}));
vi.mock('./scene3d/Scene3D', () => ({
  Scene3D: (props: typeof scene.props) => {
    scene.props = props;
    return <canvas data-testid="welcome-3d" />;
  },
}));

/** Pretend the screen is `width` wide, with or without a "reduce motion" setting. */
function mockViewport(width: number, reducedMotion = false) {
  window.matchMedia = ((query: string) => ({
    matches: query.includes('prefers-reduced-motion')
      ? reducedMotion
      : width >= Number(/min-width:\s*(\d+)px/.exec(query)?.[1]),
    media: query,
    addEventListener: () => {},
    removeEventListener: () => {},
  })) as unknown as typeof window.matchMedia;
}

const withText = makeSiteData({
  profile: { ...profile, welcome: { role: 'Test role', tagline: 'Test tagline.' } },
});

function renderWelcome(data = withText) {
  return render(
    <SiteDataProvider data={data}>
      <Welcome>
        <button type="button">page button</button>
      </Welcome>
    </SiteDataProvider>,
  );
}

const welcome = () => screen.queryByTestId('welcome');
const overlay = () => screen.getByTestId('welcome');

/** A finger (or mouse) going down at `from`, moving to `to` and lifting there. */
function swipe(from: number, to: number) {
  const el = overlay();
  fireEvent.pointerDown(el, { pointerId: 1, clientY: from });
  fireEvent.pointerMove(el, { pointerId: 1, clientY: to });
  fireEvent.pointerUp(el, { pointerId: 1, clientY: to });
}

/** Lets the lift-away finish, so the overlay is removed. */
const finishLeaving = () => act(() => void vi.advanceTimersByTime(600));

describe('Welcome', () => {
  beforeEach(() => {
    vi.useFakeTimers();
    mockViewport(1280); // a desktop, unless a test says otherwise
  });
  afterEach(() => vi.useRealTimers());

  it('is there from the first render, over the page, and names itself as a dialog', () => {
    renderWelcome();
    const dialog = screen.getByRole('dialog', { name: 'Welcome' });
    expect(dialog.getAttribute('aria-modal')).toBe('true');
    // The page content is still in the document (it is what search engines read).
    expect(screen.getByText('page button')).toBeTruthy();
  });

  it('shows the name big, then the role and tagline', () => {
    renderWelcome();
    const text = overlay().textContent ?? '';
    expect(text).toContain('Oluwasemilore');
    // The welcome shows the first name only; the page keeps the full name.
    expect(text).not.toContain('Odusola');
    expect(screen.getByText('Test role')).toBeTruthy();
    expect(screen.getByText('Test tagline.')).toBeTruthy();
  });

  it('leaves out a role or tagline that has not been written yet', () => {
    renderWelcome(makeSiteData());
    expect(overlay().textContent).toContain('Oluwasemilore');
    expect(screen.queryByText('Test role')).toBeNull();
    expect(overlay().querySelector('.welcome-role')).toBeNull();
    expect(overlay().querySelector('.welcome-tagline')).toBeNull();
  });

  it('uses a paragraph for the name, because the page has its own heading', () => {
    renderWelcome();
    expect(overlay().querySelector('h1, h2, h3')).toBeNull();
  });

  it('draws one fish for each skill it knows, and hides the whole aquarium from screen readers', () => {
    renderWelcome();
    // The fixture lists TypeScript, Python, Node.js and Pandas, and all four are picks.
    const labels = screen.getAllByTestId('welcome-fish').map((fish) => fish.textContent);
    expect(labels.sort()).toEqual(['Node.js', 'Pandas', 'Python', 'TypeScript']);
    expect(screen.getByTestId('welcome-water').getAttribute('aria-hidden')).toBe('true');
  });

  it('locks the page underneath while it is open, and frees it afterwards', () => {
    renderWelcome();
    const page = screen.getByText('page button').parentElement!;
    expect(page.inert).toBe(true);
    fireEvent.keyDown(overlay(), { key: 'Enter' });
    expect(page.inert).toBe(false);
  });

  it('has no Continue button: the only control is the swipe-up line', () => {
    renderWelcome();
    const buttons = Array.from(overlay().querySelectorAll('button')).map((b) => b.textContent);
    expect(buttons).toEqual(['Swipe up to enter']);
  });

  describe('swiping up', () => {
    it('a long swipe up lifts it away and removes it', () => {
      renderWelcome();
      swipe(600, 300);
      expect(overlay().style.transform).toBe('translateY(-100%)');
      expect(overlay().getAttribute('data-leaving')).toBe('true');
      finishLeaving();
      expect(welcome()).toBeNull();
    });

    it('follows the finger while it moves', () => {
      renderWelcome();
      const el = overlay();
      fireEvent.pointerDown(el, { pointerId: 1, clientY: 600 });
      fireEvent.pointerMove(el, { pointerId: 1, clientY: 540 });
      expect(el.style.transform).toBe('translateY(-60px)');
    });

    it('a short, slow drag springs back and stays', async () => {
      vi.useRealTimers(); // the speed rule reads real time between the events
      renderWelcome();
      const el = overlay();
      fireEvent.pointerDown(el, { pointerId: 1, clientY: 600 });
      fireEvent.pointerMove(el, { pointerId: 1, clientY: 560 });
      await new Promise((resolve) => setTimeout(resolve, 250));
      fireEvent.pointerUp(el, { pointerId: 1, clientY: 560 });
      expect(el.style.transform).toBe('translateY(0px)');
      expect(welcome()).not.toBeNull();
    });

    it('dragging down does nothing', () => {
      renderWelcome();
      swipe(300, 700);
      expect(overlay().style.transform).toBe('translateY(0px)');
      finishLeaving();
      expect(welcome()).not.toBeNull();
    });

    it('a plain tap does not count as a drag', () => {
      renderWelcome();
      swipe(500, 498);
      finishLeaving();
      expect(welcome()).not.toBeNull();
    });
  });

  describe('other ways in', () => {
    it('scrolling the mouse wheel down enters; scrolling up does not', () => {
      renderWelcome();
      fireEvent.wheel(overlay(), { deltaY: -120 });
      finishLeaving();
      expect(welcome()).not.toBeNull();
      fireEvent.wheel(overlay(), { deltaY: 120 });
      finishLeaving();
      expect(welcome()).toBeNull();
    });

    it.each(['Enter', ' ', 'ArrowUp', 'ArrowDown', 'PageDown', 'Escape'])(
      'the %j key enters',
      (key) => {
        renderWelcome();
        fireEvent.keyDown(overlay(), { key });
        finishLeaving();
        expect(welcome()).toBeNull();
      },
    );

    it('other keys do not (Tab still moves between controls)', () => {
      renderWelcome();
      fireEvent.keyDown(overlay(), { key: 'Tab' });
      fireEvent.keyDown(overlay(), { key: 'a' });
      finishLeaving();
      expect(welcome()).not.toBeNull();
    });

    it('the swipe-up line is a real button, so a click or screen reader can enter', () => {
      renderWelcome();
      fireEvent.click(screen.getByRole('button', { name: 'Swipe up to enter' }));
      finishLeaving();
      expect(welcome()).toBeNull();
    });

    it('moves keyboard focus into the welcome when it opens', () => {
      renderWelcome();
      expect(document.activeElement).toBe(overlay());
    });
  });

  it('has no accessibility violations', async () => {
    vi.useRealTimers();
    const { container } = renderWelcome();
    expect(await axeViolations(container)).toEqual([]);
  });
});

describe('Welcome on different screens', () => {
  beforeEach(() => {
    vi.useFakeTimers();
    scene.props = {};
  });
  afterEach(() => vi.useRealTimers());

  it('does not appear on a phone: the page is there, unlocked, and nothing covers it', () => {
    mockViewport(500);
    renderWelcome();
    expect(welcome()).toBeNull();
    const page = screen.getByText('page button').parentElement!;
    expect(page.inert).toBe(false);
    expect(screen.queryByTestId('welcome-3d')).toBeNull();
  });

  it('appears from tablet width up (768px is the first width that gets it)', () => {
    mockViewport(767);
    const { unmount } = renderWelcome();
    expect(welcome()).toBeNull();
    unmount();

    mockViewport(768);
    renderWelcome();
    expect(welcome()).not.toBeNull();
  });

  it('draws the 3D scene on a tablet or desktop that allows motion', () => {
    mockViewport(900);
    renderWelcome();
    expect(screen.getByTestId('welcome-3d')).toBeTruthy();
  });

  it('keeps the 2D aquarium alone when the visitor asked for reduced motion', () => {
    mockViewport(1280, true);
    renderWelcome();
    expect(welcome()).not.toBeNull();
    expect(screen.queryByTestId('welcome-3d')).toBeNull();
    expect(screen.getAllByTestId('welcome-fish').length).toBeGreaterThan(0);
  });

  it('marks itself when the 3D scene is ready', () => {
    mockViewport(1280);
    renderWelcome();
    expect(overlay().getAttribute('data-3d')).toBeNull();
    act(() => scene.props.onReady?.());
    expect(overlay().getAttribute('data-3d')).toBe('true');
  });

  it('gives the 3D scene the first name to draw, on one line, in capitals', () => {
    mockViewport(1280);
    renderWelcome();
    expect(scene.props.lines).toEqual(['OLUWASEMILORE']);
  });

  it('keeps the HTML name in normal case for screen readers, and lets CSS draw it in capitals', () => {
    mockViewport(1280);
    renderWelcome();
    expect(overlay().querySelector('[data-welcome-name]')!.textContent).toBe('Oluwasemilore');
    const css = readFileSync(join(__dirname, '../../app/globals.css'), 'utf8');
    const rule = /\.welcome-name \{([^}]*)\}/.exec(css)?.[1] ?? '';
    expect(rule).toMatch(/text-transform:\s*uppercase/);
    expect(rule).toMatch(/white-space:\s*nowrap/);
  });

  it('keeps the HTML name when the glass letters have not arrived (or the font failed)', () => {
    mockViewport(1280);
    renderWelcome();
    act(() => scene.props.onReady?.());
    expect(overlay().getAttribute('data-name-3d')).toBeNull();
    expect(overlay().querySelector('[data-welcome-name]')).not.toBeNull();
  });

  it('lets the HTML name step aside once the glass letters show, but keeps it for readers', () => {
    mockViewport(1280);
    renderWelcome();
    act(() => scene.props.onNameReady?.());
    expect(overlay().getAttribute('data-name-3d')).toBe('true');
    const name = overlay().querySelector('[data-welcome-name]')!;
    // Still in the page and not hidden from assistive technology: only faded out visually.
    expect(name.textContent).toContain('Oluwasemilore');
    expect(name.closest('[aria-hidden="true"]')).toBeNull();
  });

  it('gives the 3D scene the skills as fish to put in the letters', () => {
    mockViewport(1280);
    renderWelcome();
    const names = scene.props.fish?.map((kind) => kind.name) ?? [];
    expect(names).toContain('Python');
    expect(scene.props.fish?.find((kind) => kind.name === 'Python')?.type).toBe('hero');
  });

  it('keeps the 2D fish until the 3D fish are swimming, then lets them step aside', () => {
    mockViewport(1280);
    renderWelcome();
    act(() => scene.props.onNameReady?.());
    // The letters alone are not enough: the skills must not vanish before their replacements.
    expect(overlay().getAttribute('data-fish-3d')).toBeNull();
    expect(screen.getAllByTestId('welcome-fish').length).toBeGreaterThan(0);

    act(() => scene.props.onFishReady?.());
    expect(overlay().getAttribute('data-fish-3d')).toBe('true');
    // Still in the page (hidden from readers anyway: the layer is decoration), only faded out.
    expect(screen.getAllByTestId('welcome-fish').length).toBeGreaterThan(0);
  });

  it('drops the 3D scene and keeps the 2D aquarium when the browser has no WebGL', () => {
    mockViewport(1280);
    renderWelcome();
    act(() => scene.props.onUnavailable?.());
    expect(screen.queryByTestId('welcome-3d')).toBeNull();
    expect(overlay().getAttribute('data-3d')).toBeNull();
    expect(screen.getAllByTestId('welcome-fish').length).toBeGreaterThan(0);
  });

  it('hands the name and the fish back to the 2D welcome if the graphics are lost', () => {
    mockViewport(1280);
    renderWelcome();
    act(() => {
      scene.props.onReady?.();
      scene.props.onNameReady?.();
      scene.props.onFishReady?.();
    });
    expect(overlay().getAttribute('data-name-3d')).toBe('true');
    act(() => scene.props.onUnavailable?.());
    expect(screen.queryByTestId('welcome-3d')).toBeNull();
    // Nothing is left telling the HTML name and the flat fish to stay faded out.
    for (const flag of ['data-3d', 'data-name-3d', 'data-fish-3d']) {
      expect(overlay().getAttribute(flag)).toBeNull();
    }
  });

  it('still swipes up to enter with the 3D scene running', () => {
    mockViewport(1280);
    renderWelcome();
    swipe(600, 300);
    act(() => void vi.advanceTimersByTime(600));
    expect(welcome()).toBeNull();
    expect(screen.queryByTestId('welcome-3d')).toBeNull(); // removed with it, so it is freed
  });
});

describe('welcome motion', () => {
  // Same rule as the chef: moving things are only declared where motion is allowed.
  const css = readFileSync(join(__dirname, '../../app/globals.css'), 'utf8');
  const section = css.slice(css.indexOf('---- Welcome screen'));
  const motionStart = section.indexOf('@media (prefers-reduced-motion: no-preference)');

  it('keeps every animation inside the no-preference block', () => {
    expect(motionStart).toBeGreaterThan(0);
    const stillPart = section.slice(0, motionStart);
    // Keyframes may sit outside (they do nothing alone). An `animation:` declaration may not.
    expect(stillPart).not.toMatch(/^\s+animation[a-z-]*:/m);
    const motionPart = section.slice(motionStart);
    for (const name of ['fish-swim', 'fish-bob', 'fish-wag', 'bubble-rise', 'weed-sway']) {
      expect(motionPart).toContain(`animation: ${name}`);
    }
  });

  it('hides the welcome from the first paint on a phone, so it never flashes', () => {
    expect(section).toMatch(/@media \(max-width: 767px\) \{\s*\.welcome \{\s*display: none;/);
  });

  it('fades the HTML name out with opacity only, so readers keep it and the glass can measure it', () => {
    const rule = /\.welcome\[data-name-3d\] \.welcome-name \{([^}]*)\}/.exec(section)?.[1] ?? '';
    expect(rule).toMatch(/opacity:\s*0/);
    // display: none or visibility: hidden would remove it from screen readers and from layout.
    expect(rule).not.toMatch(/display:|visibility:/);
  });

  it('fades the flat fish out with opacity only once the 3D fish are in', () => {
    const rule = /\.welcome\[data-fish-3d\] \.fish \{([^}]*)\}/.exec(section)?.[1] ?? '';
    expect(rule).toMatch(/opacity:\s*0/);
    expect(rule).not.toMatch(/display:|visibility:/);
  });

  it('rests the fish at their own spots when motion is reduced', () => {
    expect(section.slice(0, motionStart)).toMatch(/\.fish \{[^}]*left: var\(--rest\)/);
  });
});
