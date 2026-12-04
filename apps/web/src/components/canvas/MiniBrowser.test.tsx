import type * as ReactFlowModule from '@xyflow/react';
import { fireEvent, render, screen, within } from '@testing-library/react';
import { afterEach, beforeAll, describe, expect, it, vi } from 'vitest';
import { SiteDataProvider } from '@/components/SiteDataProvider';
import { makeSiteData } from '@/test/fixtures';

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

import CanvasView from './CanvasView';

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

function renderCanvas() {
  return render(
    <SiteDataProvider data={makeSiteData()}>
      <CanvasView />
    </SiteDataProvider>,
  );
}

// A pretend GitHub: the repo, its languages and README. `repoStatus` lets a test make it fail.
function stubGithub(repoStatus = 200) {
  vi.stubGlobal(
    'fetch',
    vi.fn(async (url: string) => {
      const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status });
      if (url.endsWith('/languages')) return json({ TypeScript: 900, CSS: 100 });
      if (url.endsWith('/readme')) {
        return new Response('<h1>Hello README</h1>', { status: repoStatus === 200 ? 200 : 404 });
      }
      return repoStatus === 200
        ? json({
            full_name: 'example/api-thing',
            description: 'A tidy API',
            html_url: 'https://github.com/example/api-thing',
            stargazers_count: 12,
            forks_count: 3,
            language: 'TypeScript',
            topics: ['api'],
            homepage: 'https://api-thing.example.com',
            license: { spdx_id: 'MIT' },
            default_branch: 'main',
            pushed_at: '2026-03-14T10:00:00Z',
          })
        : json({ message: 'Not Found' }, repoStatus);
    }),
  );
}

// Put the real fetch back, but keep the browser stubs React Flow needs (set in beforeAll).
const realFetch = globalThis.fetch;
afterEach(() => vi.stubGlobal('fetch', realFetch));

const dialog = () => screen.queryByRole('dialog', { name: 'Mini browser' });
const link = (name: RegExp) => screen.getAllByRole('link', { name })[0]!;

describe('canvas mini browser', () => {
  it('is closed until an outside link is clicked', () => {
    renderCanvas();
    expect(dialog()).toBeNull();
  });

  it('opens an outside link inside the window instead of leaving the page', () => {
    renderCanvas();
    const live = link(/^Live/);
    // preventDefault is what stops the browser from navigating away.
    const notPrevented = fireEvent.click(live);
    expect(notPrevented).toBe(false);

    const browser = dialog()!;
    const frame = within(browser).getByTitle('Preview of api-thing.example.com');
    expect(frame.getAttribute('src')).toBe('https://api-thing.example.com/');
    expect(frame.getAttribute('sandbox')).not.toContain('allow-top-navigation');
    expect((within(browser).getByLabelText('Address') as HTMLInputElement).value).toBe(
      'https://api-thing.example.com/',
    );
    // The way out is always there.
    const newTab = within(browser).getByRole('link', { name: /Open in new tab/ });
    expect(newTab.getAttribute('href')).toBe('https://api-thing.example.com/');
    expect(newTab.getAttribute('target')).toBe('_blank');
  });

  it('moves focus into the window and gives it back to the link on Escape', () => {
    renderCanvas();
    const live = link(/^Live/);
    live.focus();
    fireEvent.click(live);
    expect(document.activeElement).toBe(dialog());
    fireEvent.keyDown(dialog()!, { key: 'Escape' });
    expect(dialog()).toBeNull();
    expect(document.activeElement).toBe(live);
  });

  it("shows a GitHub repo as a preview built from GitHub's API instead of embedding it", async () => {
    stubGithub();
    renderCanvas();
    fireEvent.click(link(/^GitHub/));
    const browser = dialog()!;
    // Never an iframe of github.com itself.
    expect(within(browser).queryByTitle(/Preview of/)).toBeNull();
    expect(await within(browser).findByRole('heading', { name: 'example/api-thing' })).toBeTruthy();
    expect(within(browser).getByText('A tidy API')).toBeTruthy();
    expect(within(browser).getByText('12 stars')).toBeTruthy();
    expect(within(browser).getByText('TypeScript')).toBeTruthy();
    const readme = within(browser).getByTitle('README of example/api-thing');
    expect(readme.getAttribute('sandbox')).not.toContain('allow-scripts');
    expect(readme.getAttribute('srcdoc')).toContain('Hello README');
    expect(within(browser).getByRole('link', { name: 'View on GitHub' }).getAttribute('href')).toBe(
      'https://github.com/example/api-thing',
    );
    // The project's own site opens inside this same window.
    fireEvent.click(within(browser).getByRole('button', { name: 'Open the live site' }));
    expect(within(browser).getByTitle('Preview of api-thing.example.com')).toBeTruthy();
  });

  it('says so, with a way out, when GitHub has no such repo', async () => {
    stubGithub(404);
    renderCanvas();
    fireEvent.click(link(/^Live/));
    // A different repo from the other test: successful lookups are remembered for the visit.
    fireEvent.change(within(dialog()!).getByLabelText('Address'), {
      target: { value: 'https://github.com/example/missing' },
    });
    fireEvent.click(within(dialog()!).getByRole('button', { name: 'Go' }));
    expect((await within(dialog()!).findByRole('alert')).textContent).toMatch(/could not be found/);
    expect(
      within(dialog()!).getByRole('link', { name: 'Open example/missing on GitHub' }),
    ).toBeTruthy();
  });

  it('explains other sites that refuse to be embedded, and offers a new tab', () => {
    renderCanvas();
    fireEvent.click(link(/^Live/));
    const address = within(dialog()!).getByLabelText('Address');
    fireEvent.change(address, { target: { value: 'https://www.linkedin.com/in/someone' } });
    fireEvent.click(within(dialog()!).getByRole('button', { name: 'Go' }));
    const browser = dialog()!;
    expect(within(browser).queryByTitle(/Preview of/)).toBeNull();
    expect(within(browser).getByText(/linkedin.com can.t be shown here/)).toBeTruthy();
    const open = within(browser).getByRole('link', { name: 'Open linkedin.com in a new tab' });
    expect(open.getAttribute('href')).toBe('https://www.linkedin.com/in/someone');
  });

  it('leaves modified clicks and downloads alone', () => {
    renderCanvas();
    fireEvent.click(link(/^Live/), { ctrlKey: true });
    fireEvent.click(link(/Download Backend CV/));
    expect(dialog()).toBeNull();
  });

  it('opens any address typed in, adds https, and rejects non-web addresses', () => {
    renderCanvas();
    fireEvent.click(link(/^Live/));
    const browser = dialog()!;
    const address = within(browser).getByLabelText('Address');

    fireEvent.change(address, { target: { value: 'javascript:alert(1)' } });
    fireEvent.click(within(browser).getByRole('button', { name: 'Go' }));
    expect(within(browser).getByRole('alert').textContent).toMatch(/web address/);
    expect(within(browser).getByTitle('Preview of api-thing.example.com')).toBeTruthy();

    fireEvent.change(address, { target: { value: 'example.org/docs' } });
    fireEvent.click(within(browser).getByRole('button', { name: 'Go' }));
    expect(within(browser).getByTitle('Preview of example.org').getAttribute('src')).toBe(
      'https://example.org/docs',
    );
  });

  it('goes back to the page it came from, and closes with the button', () => {
    renderCanvas();
    fireEvent.click(link(/^Live/));
    const browser = dialog()!;
    fireEvent.change(within(browser).getByLabelText('Address'), {
      target: { value: 'example.org' },
    });
    fireEvent.click(within(browser).getByRole('button', { name: 'Go' }));
    fireEvent.click(within(browser).getByRole('button', { name: 'Back' }));
    expect(within(browser).getByTitle('Preview of api-thing.example.com')).toBeTruthy();
    fireEvent.click(within(browser).getByRole('button', { name: 'Close' }));
    expect(dialog()).toBeNull();
  });
});
