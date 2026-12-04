/**
 * The quality guard (Amendment 4, module 12). It watches the frame rate while the welcome is up
 * and, if the machine cannot keep up, gives up one costly nicety at a time (see `scene.ts` for the
 * list: bloom, then sharpness, then the refracting glass).
 *
 * It only ever steps down: stepping back up would make a machine on the edge flicker between two
 * looks. The next visit starts from full quality again.
 *
 * A browser that is itself holding pages to 30 frames a second (a battery saver, some embedded
 * previews) looks the same to it as a slow machine, so it will step down there too.
 */

/** Fewer frames a second than this, on average, is too slow. */
export const SLOW_FPS = 45;
/** Nothing is judged while the letters arrive and the tanks fill. */
export const SETTLE_SECONDS = 5;
/** The frame rate is averaged over this long. */
export const WINDOW_SECONDS = 3;
/** After a step down, the picture gets this long to steady before it is judged again. */
export const RECOVER_SECONDS = 2;

export interface QualityStep {
  /** What the picture is called once this step has been taken. */
  readonly name: string;
  apply(): void;
}

export interface QualityGuard {
  /** Call every frame with the seconds since the last one. */
  frame(seconds: number): void;
}

/** `steps` are taken in order, the cheapest loss first. */
export function createQualityGuard(steps: readonly QualityStep[]): QualityGuard {
  let next = 0;
  let wait = SETTLE_SECONDS;
  let time = 0;
  let frames = 0;

  return {
    frame(seconds) {
      // A step of no time is the first frame, or the first after the tab was hidden.
      if (next >= steps.length || seconds <= 0) return;
      if (wait > 0) {
        wait -= seconds;
        return;
      }
      time += seconds;
      frames += 1;
      if (time < WINDOW_SECONDS) return;
      const slow = frames / time < SLOW_FPS;
      time = 0;
      frames = 0;
      if (!slow) return;
      steps[next]!.apply();
      next += 1;
      wait = RECOVER_SECONDS;
    },
  };
}
