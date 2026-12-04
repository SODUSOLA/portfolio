import { render, waitFor } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';

afterEach(() => {
  delete window.turnstile;
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
  vi.resetModules();
});

describe('Turnstile theme', () => {
  it('follows the system unless told a theme, and draws again when it changes', async () => {
    // The site key is read when the module loads, so set it first.
    vi.stubEnv('NEXT_PUBLIC_TURNSTILE_SITE_KEY', 'test-site-key');
    // Everything is "near the viewport", so the widget is drawn at once.
    vi.stubGlobal(
      'IntersectionObserver',
      class {
        constructor(private seen: (entries: { isIntersecting: boolean }[]) => void) {}
        observe() {
          this.seen([{ isIntersecting: true }]);
        }
        disconnect() {}
      },
    );
    const draw = vi.fn((_element: HTMLElement, _options: { theme?: string }) => 'widget-1');
    const remove = vi.fn();
    window.turnstile = { render: draw, remove };
    // Stands in for the Cloudflare script, which tests never fetch.
    vi.spyOn(document.head, 'appendChild').mockImplementation((node) => {
      queueMicrotask(() => (node as HTMLScriptElement).onload?.(new Event('load')));
      return node;
    });

    const { Turnstile } = await import('./Turnstile');
    const onToken = vi.fn();
    const view = render(<Turnstile onToken={onToken} resetKey={0} />);
    await waitFor(() => expect(draw).toHaveBeenCalledTimes(1));
    expect(draw.mock.calls[0]![1].theme).toBe('auto');

    view.rerender(<Turnstile onToken={onToken} resetKey={0} theme="dark" />);
    await waitFor(() => expect(draw).toHaveBeenCalledTimes(2));
    expect(remove).toHaveBeenCalledWith('widget-1');
    expect(draw.mock.calls[1]![1].theme).toBe('dark');
    vi.restoreAllMocks();
  });
});
