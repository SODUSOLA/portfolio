import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';
import { DESKTOP_QUERY } from '@/lib/config';

const css = readFileSync(resolve(process.cwd(), 'src/app/globals.css'), 'utf8');

describe('room around a focused control in the simple view', () => {
  it('clears the sticky header', () => {
    expect(css).toMatch(/\nhtml\s*\{[^}]*scroll-padding-top:\s*5rem;/);
  });

  // jsdom does no layout, so this only guards the rule; the overlap itself was checked in a browser.
  it('clears the floating view button wherever that button is shown', () => {
    const rule = css.match(
      /@media ([^{]+)\{\s*html:has\(\.simple-theme\)\s*\{\s*scroll-padding-bottom:\s*4\.5rem;/,
    );
    expect(rule?.[1]?.trim()).toBe(DESKTOP_QUERY);
  });
});
