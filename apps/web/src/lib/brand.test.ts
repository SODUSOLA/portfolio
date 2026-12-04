import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';
import { BRAND } from './brand';

const css = readFileSync(resolve(process.cwd(), 'src/app/globals.css'), 'utf8');
const icon = readFileSync(resolve(process.cwd(), 'src/app/icon.svg'), 'utf8');

/** The light-theme value of a `--token: light-dark(light, dark);` line in globals.css. */
function lightValue(token: string): string {
  const match = css.match(new RegExp(`${token}:\\s*light-dark\\((#[0-9a-fA-F]{6}),`));
  if (!match) throw new Error(`${token} not found in globals.css`);
  return match[1]!.toLowerCase();
}

describe('brand values copied outside globals.css', () => {
  it('match the light-theme tokens they stand for', () => {
    expect(BRAND.page).toBe(lightValue('--page'));
    expect(BRAND.ink).toBe(lightValue('--ink'));
    expect(BRAND.muted).toBe(lightValue('--muted'));
    expect(BRAND.sticker).toBe(lightValue('--sticker-pink'));
    expect(BRAND.faviconBackground).toBe(lightValue('--sticker-yellow'));
  });

  it('are the colours the favicon uses', () => {
    expect(icon).toContain(`fill="${BRAND.faviconBackground}"`);
    expect(icon).toContain(`stroke="${BRAND.ink}"`);
  });

  it('keep the brand anchors: burnt orange actions and the amber canvas accent', () => {
    expect(lightValue('--accent')).toBe('#c2410c');
    expect(css).toMatch(/--cv-accent:\s*#fbbf24;/i);
  });
});
