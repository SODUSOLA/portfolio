import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { AVATAR_STATES } from '@/lib/order-form';
import { ChefAvatar } from './ChefAvatar';

const POSE = { idle: 'idle', chopping: 'chopping', stirring: 'stirring', serving: 'serving' };

describe('<ChefAvatar>', () => {
  it.each(AVATAR_STATES)('draws exactly one pose for "%s"', (state) => {
    const { container } = render(<ChefAvatar state={state} variant="canvas" />);
    const poses = [...container.querySelectorAll('[data-pose]')];
    expect(poses.map((pose) => pose.getAttribute('data-pose'))).toEqual([POSE[state]]);
    expect(screen.getByTestId('chef-avatar').getAttribute('data-state')).toBe(state);
  });

  it('is decoration: hidden from assistive tech and not focusable', () => {
    render(<ChefAvatar state="idle" variant="simple" />);
    const svg = screen.getByTestId('chef-avatar');
    expect(svg.getAttribute('aria-hidden')).toBe('true');
    expect(svg.getAttribute('focusable')).toBe('false');
    expect(svg.querySelector('title, desc')).toBeNull();
  });

  it('shuts its eyes only when serving', () => {
    const { container, rerender } = render(<ChefAvatar state="chopping" variant="canvas" />);
    expect(container.querySelector('[data-part="eyes-open"]')).not.toBeNull();
    expect(container.querySelector('[data-part="eyes-closed"]')).toBeNull();
    rerender(<ChefAvatar state="serving" variant="canvas" />);
    expect(container.querySelector('[data-part="eyes-open"]')).toBeNull();
    expect(container.querySelector('[data-part="eyes-closed"]')).not.toBeNull();
  });

  it('is black and white: only the ink and background tokens of each view', () => {
    for (const [variant, prefix] of [
      ['canvas', 'cv-'],
      ['simple', ''],
    ] as const) {
      const { container, unmount } = render(<ChefAvatar state="chopping" variant={variant} />);
      // Nothing sets a raw colour: fills and strokes all come from classes.
      expect(container.innerHTML).not.toMatch(/(fill|stroke)="(#|rgb|hsl)/i);
      // Only look inside class="..." (attributes like stroke-linecap are not colours).
      const classes = [...container.innerHTML.matchAll(/class="([^"]*)"/g)].flatMap((match) =>
        match[1]!.split(/\s+/),
      );
      const colours = classes
        .map((name) => /^(?:fill|stroke)-([a-z-]+|\S+)$/.exec(name)?.[1])
        .filter((name): name is string => name !== undefined);
      for (const colour of colours) {
        if (colour === 'none' || colour === '0' || /^\[/.test(colour)) continue; // not colours
        // Black and white: only the ink and the background of that view's palette.
        const known = prefix ? /^cv-(ink|bg)$/.test(colour) : /^(ink|page)$/.test(colour);
        expect(known, `${variant}: ${colour}`).toBe(true);
      }
      unmount();
    }
  });

  it('moves only through CSS that reduced-motion switches off, and the hat tip stays still', () => {
    const css = readFileSync(join(__dirname, '../../app/globals.css'), 'utf8');
    // The chef's animations are declared inside a "no preference" media query...
    const motion = css.slice(css.indexOf('@media (prefers-reduced-motion: no-preference)'));
    for (const name of ['chef-blink', 'chef-chop', 'chef-stir', 'chef-steam', 'chef-serve']) {
      expect(motion).toMatch(new RegExp(`animation:\\s*${name}`));
    }
    // ...so nothing outside it animates a chef part.
    const outside = css.slice(0, css.indexOf('@media (prefers-reduced-motion: no-preference)'));
    expect(outside).not.toMatch(/\.chef[-\w]*\s*\{[^}]*animation:/);
    // The hat tip is a still transform, not an animation.
    expect(css).toMatch(/\.chef-hat-tip\s*\{[^}]*transform:\s*rotate/);
  });
});
