import { existsSync, readFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { describe, expect, it } from 'vitest';

const sheet = resolve(process.cwd(), 'src/app/globals.css');
const css = readFileSync(sheet, 'utf8');
const face = css.match(/@font-face\s*\{[^}]*'Open Sans Variable'[^}]*\}/)?.[0] ?? '';

describe('the simple view font', () => {
  it('points at a Latin Open Sans file that is installed', () => {
    const url = face.match(/url\('([^']+)'\)/)?.[1] ?? '';
    expect(url).toContain('open-sans-latin-wght-normal.woff2');
    expect(existsSync(resolve(dirname(sheet), url))).toBe(true);
  });

  it('covers the weights in use and never hides text while it loads', () => {
    expect(face).toContain('font-weight: 300 800;');
    expect(face).toContain('font-display: swap;');
  });

  it('is asked for first by the simple view', () => {
    expect(css).toMatch(/\.simple-theme\s*\{[^}]*font-family:\s*'Open Sans Variable',/);
  });

  it('is stood in for by a system face of the same size while it loads', () => {
    expect(css).toMatch(/\.simple-theme\s*\{[^}]*'Open Sans Variable',\s*'Open Sans Stand-in',/);
    const standIn = css.match(/@font-face\s*\{[^}]*'Open Sans Stand-in'[^}]*\}/)?.[0] ?? '';
    expect(standIn).toContain("local('Arial')");
    expect(standIn).toContain('size-adjust:');
  });

  it('is not fetched while the view is still hidden on canvas-sized screens', () => {
    expect(css).toMatch(
      /\[data-view='pending'\] \.simple-theme\s*\{\s*font-family:\s*sans-serif;\s*\}/,
    );
  });
});
