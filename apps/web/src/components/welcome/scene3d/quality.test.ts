import { describe, expect, it, vi } from 'vitest';
import {
  RECOVER_SECONDS,
  SETTLE_SECONDS,
  SLOW_FPS,
  WINDOW_SECONDS,
  createQualityGuard,
} from './quality';

const steps = (...names: string[]) => names.map((name) => ({ name, apply: vi.fn() }));

/** Runs the guard for `seconds` at a steady `fps`. */
function run(guard: ReturnType<typeof createQualityGuard>, seconds: number, fps: number) {
  for (let i = 0; i < Math.round(seconds * fps); i += 1) guard.frame(1 / fps);
}

describe('createQualityGuard', () => {
  it('leaves a quick machine alone', () => {
    const list = steps('a', 'b');
    run(createQualityGuard(list), 120, 60);
    expect(list[0]!.apply).not.toHaveBeenCalled();
  });

  it('judges nothing while the letters settle in', () => {
    const list = steps('a');
    run(createQualityGuard(list), SETTLE_SECONDS + WINDOW_SECONDS - 0.5, 20);
    expect(list[0]!.apply).not.toHaveBeenCalled();
  });

  it('gives up one thing at a time on a slow machine, in order, and only once each', () => {
    const list = steps('a', 'b', 'c');
    const guard = createQualityGuard(list);
    run(guard, SETTLE_SECONDS + WINDOW_SECONDS + 0.2, 25);
    expect(list.map((s) => s.apply.mock.calls.length)).toEqual([1, 0, 0]);
    run(guard, RECOVER_SECONDS + WINDOW_SECONDS + 0.2, 25);
    expect(list.map((s) => s.apply.mock.calls.length)).toEqual([1, 1, 0]);
    run(guard, 60, 25);
    expect(list.map((s) => s.apply.mock.calls.length)).toEqual([1, 1, 1]);
  });

  it('stops giving things up once the machine keeps up', () => {
    const list = steps('a', 'b');
    const guard = createQualityGuard(list);
    run(guard, SETTLE_SECONDS + WINDOW_SECONDS + 0.2, 30);
    run(guard, 60, 60);
    expect(list[1]!.apply).not.toHaveBeenCalled();
  });

  it('draws the line at the target frame rate', () => {
    const list = steps('a');
    const guard = createQualityGuard(list);
    run(guard, 40, SLOW_FPS + 3);
    expect(list[0]!.apply).not.toHaveBeenCalled();
    run(guard, 10, SLOW_FPS - 3);
    expect(list[0]!.apply).toHaveBeenCalledTimes(1);
  });

  it('shrugs off a brief stutter, and a pause with no time in it', () => {
    const list = steps('a');
    const guard = createQualityGuard(list);
    run(guard, SETTLE_SECONDS + 1, 60);
    guard.frame(0.1); // one long frame: the scene never reports a longer one
    guard.frame(0);
    run(guard, 20, 60);
    expect(list[0]!.apply).not.toHaveBeenCalled();
  });

  it('copes with having nothing to give up', () => {
    expect(() => run(createQualityGuard([]), 30, 10)).not.toThrow();
  });
});
