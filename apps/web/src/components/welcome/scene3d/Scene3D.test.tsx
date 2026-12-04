import { render, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const createScene = vi.hoisted(() => vi.fn());
vi.mock('./scene', () => ({ createScene }));

import { Scene3D } from './Scene3D';

describe('Scene3D', () => {
  beforeEach(() => {
    createScene.mockReset();
    window.history.replaceState(null, '', '/');
  });
  afterEach(() => window.history.replaceState(null, '', '/'));

  it('is a canvas that screen readers skip', () => {
    createScene.mockReturnValue({ dispose: vi.fn() });
    render(<Scene3D />);
    const canvas = screen.getByTestId('welcome-3d');
    expect(canvas.tagName).toBe('CANVAS');
    expect(canvas.getAttribute('aria-hidden')).toBe('true');
  });

  it('starts the scene on its canvas and says it is ready', async () => {
    createScene.mockReturnValue({ dispose: vi.fn() });
    const onReady = vi.fn();
    render(<Scene3D onReady={onReady} />);
    await waitFor(() => expect(onReady).toHaveBeenCalledTimes(1));
    expect(createScene).toHaveBeenCalledWith(
      screen.getByTestId('welcome-3d'),
      expect.objectContaining({ debug: false }),
    );
  });

  it('turns on the debug box with ?scene=debug', async () => {
    window.history.replaceState(null, '', '/?scene=debug');
    createScene.mockReturnValue({ dispose: vi.fn() });
    render(<Scene3D />);
    await waitFor(() => expect(createScene).toHaveBeenCalled());
    expect(createScene.mock.calls[0]![1]).toEqual(expect.objectContaining({ debug: true }));
  });

  it('lets the whole welcome screen hear the pointer, with a name tag screen readers skip', async () => {
    createScene.mockReturnValue({ dispose: vi.fn() });
    render(
      <div data-welcome data-testid="overlay">
        <div>
          <Scene3D />
        </div>
      </div>,
    );
    await waitFor(() => expect(createScene).toHaveBeenCalled());
    const label = screen.getByTestId('welcome-tip');
    expect(label.getAttribute('aria-hidden')).toBe('true');
    expect(label.hidden).toBe(true);
    expect(createScene.mock.calls[0]![1].pointer).toEqual({
      target: screen.getByTestId('overlay'),
      label,
    });
  });

  it('reports the 3D as unavailable if the graphics are lost later', async () => {
    createScene.mockReturnValue({ dispose: vi.fn() });
    const onUnavailable = vi.fn();
    render(<Scene3D onUnavailable={onUnavailable} />);
    await waitFor(() => expect(createScene).toHaveBeenCalled());
    expect(onUnavailable).not.toHaveBeenCalled();
    createScene.mock.calls[0]![1].onContextLost();
    expect(onUnavailable).toHaveBeenCalledTimes(1);
  });

  it('frees the scene when it is removed', async () => {
    const dispose = vi.fn();
    createScene.mockReturnValue({ dispose });
    const onReady = vi.fn();
    const { unmount } = render(<Scene3D onReady={onReady} />);
    await waitFor(() => expect(onReady).toHaveBeenCalled());
    unmount();
    expect(dispose).toHaveBeenCalledTimes(1);
  });

  it('says it is unavailable when the browser cannot do WebGL', async () => {
    createScene.mockImplementation(() => {
      throw new Error('Error creating WebGL context.');
    });
    const onReady = vi.fn();
    const onUnavailable = vi.fn();
    render(<Scene3D onReady={onReady} onUnavailable={onUnavailable} />);
    await waitFor(() => expect(onUnavailable).toHaveBeenCalledTimes(1));
    expect(onReady).not.toHaveBeenCalled();
  });

  it('does not start anything if it is removed before Three.js has loaded', async () => {
    createScene.mockReturnValue({ dispose: vi.fn() });
    const { unmount } = render(<Scene3D />);
    unmount(); // before the dynamic import resolves
    await new Promise((resolve) => setTimeout(resolve, 20));
    expect(createScene).not.toHaveBeenCalled();
  });

  it('hands the scene the name to draw as glass letters, one line each', async () => {
    createScene.mockReturnValue({ dispose: vi.fn() });
    render(<Scene3D lines={['Ada', 'Lovelace']} />);
    await waitFor(() => expect(createScene).toHaveBeenCalled());
    expect(createScene.mock.calls[0]![1].lines).toEqual(['Ada', 'Lovelace']);
  });

  it('passes on "the letters are showing" from the scene to its parent', async () => {
    createScene.mockReturnValue({ dispose: vi.fn() });
    const onNameReady = vi.fn();
    render(<Scene3D lines={['Ada']} onNameReady={onNameReady} />);
    await waitFor(() => expect(createScene).toHaveBeenCalled());
    expect(onNameReady).not.toHaveBeenCalled();
    createScene.mock.calls[0]![1].onNameReady();
    expect(onNameReady).toHaveBeenCalledTimes(1);
  });

  it('hands the scene the fish to put in the letters', async () => {
    createScene.mockReturnValue({ dispose: vi.fn() });
    const fish = [{ name: 'SQL', type: 'school', count: 5, size: 1, colour: 'pink' }] as const;
    render(<Scene3D lines={['Ada']} fish={[...fish]} />);
    await waitFor(() => expect(createScene).toHaveBeenCalled());
    expect(createScene.mock.calls[0]![1].fish).toEqual(fish);
  });

  it('passes on "the fish are in" from the scene to its parent', async () => {
    createScene.mockReturnValue({ dispose: vi.fn() });
    const onFishReady = vi.fn();
    render(<Scene3D lines={['Ada']} onFishReady={onFishReady} />);
    await waitFor(() => expect(createScene).toHaveBeenCalled());
    expect(onFishReady).not.toHaveBeenCalled();
    createScene.mock.calls[0]![1].onFishReady();
    expect(onFishReady).toHaveBeenCalledTimes(1);
  });

  it('does not start the scene over when the parent passes an equal list of fish again', async () => {
    createScene.mockReturnValue({ dispose: vi.fn() });
    const make = () => [
      { name: 'SQL', type: 'school', count: 5, size: 1, colour: 'pink' } as const,
    ];
    const { rerender } = render(<Scene3D lines={['Ada']} fish={make()} />);
    await waitFor(() => expect(createScene).toHaveBeenCalledTimes(1));
    rerender(<Scene3D lines={['Ada']} fish={make()} />);
    await new Promise((resolve) => setTimeout(resolve, 20));
    expect(createScene).toHaveBeenCalledTimes(1);
  });

  it('tells the scene where the HTML name is, relative to the canvas', async () => {
    createScene.mockReturnValue({ dispose: vi.fn() });
    render(
      <div data-welcome>
        <p data-welcome-name>Ada</p>
        <Scene3D lines={['Ada']} />
      </div>,
    );
    await waitFor(() => expect(createScene).toHaveBeenCalled());
    const canvas = screen.getByTestId('welcome-3d');
    const name = document.querySelector('[data-welcome-name]') as HTMLElement;
    canvas.getBoundingClientRect = () => new DOMRect(10, 20, 1000, 600);
    name.getBoundingClientRect = () => new DOMRect(110, 220, 500, 100);
    expect(createScene.mock.calls[0]![1].nameBox()).toEqual({
      left: 100,
      top: 200,
      width: 500,
      height: 100,
    });
  });

  it('says there is no name box when the page has none', async () => {
    createScene.mockReturnValue({ dispose: vi.fn() });
    render(<Scene3D lines={['Ada']} />);
    await waitFor(() => expect(createScene).toHaveBeenCalled());
    expect(createScene.mock.calls[0]![1].nameBox()).toBeNull();
  });

  it('does not restart the scene when the parent re-renders with the same name', async () => {
    createScene.mockReturnValue({ dispose: vi.fn() });
    const { rerender } = render(<Scene3D lines={['Ada', 'Lovelace']} />);
    await waitFor(() => expect(createScene).toHaveBeenCalledTimes(1));
    rerender(<Scene3D lines={['Ada', 'Lovelace']} />); // a new array, the same name
    await new Promise((resolve) => setTimeout(resolve, 20));
    expect(createScene).toHaveBeenCalledTimes(1);
  });
});
