import { existsSync, readFileSync, statSync } from 'node:fs';
import { dirname, relative, resolve } from 'node:path';
import { describe, expect, it } from 'vitest';

const src = resolve(process.cwd(), 'src');

/** The file a local import points at; `undefined` for packages (and anything not on disk). */
function fileFor(from: string, specifier: string): string | undefined {
  let base: string;
  if (specifier.startsWith('@/')) base = resolve(src, specifier.slice(2));
  else if (specifier.startsWith('.')) base = resolve(dirname(from), specifier);
  else return undefined;
  return ['', '.ts', '.tsx', '/index.ts', '/index.tsx']
    .map((ending) => base + ending)
    .find((path) => existsSync(path) && statSync(path).isFile());
}

/** Everything the simple view pulls in, followed import by import from its top component. */
function walk() {
  const files = new Set<string>();
  const packages = new Set<string>();
  const missing: string[] = [];
  const queue = [resolve(src, 'components/simple/SimpleView.tsx')];
  while (queue.length > 0) {
    const file = queue.pop()!;
    if (files.has(file)) continue;
    files.add(file);
    const code = readFileSync(file, 'utf8');
    for (const [, specifier = ''] of code.matchAll(
      /(?:\bfrom\s+|\bimport\s*\(\s*|\bimport\s+)'([^']+)'/g,
    )) {
      const local = specifier.startsWith('.') || specifier.startsWith('@/');
      const next = fileFor(file, specifier);
      if (next) queue.push(next);
      else if (local) missing.push(specifier);
      else packages.add(specifier);
    }
  }
  return {
    files: [...files].map((file) => relative(src, file)).sort(),
    packages: [...packages].sort(),
    missing,
  };
}

const { files, packages, missing } = walk();

describe('the simple view’s own rules (Simple View amendment §B and §H)', () => {
  it('is followed all the way down, including what it shares', () => {
    expect(missing).toEqual([]);
    expect(files).toContain('components/simple/Changelog.tsx');
    expect(files).toContain('components/mobile/GuestbookForm.tsx');
    expect(files).toContain('components/mobile/Turnstile.tsx');
  });

  it('imports no canvas or Kitchen code, and no 3D or animation library', () => {
    expect(files.filter((file) => /^components\/(canvas|kitchen|welcome)\//.test(file))).toEqual(
      [],
    );
    expect(
      packages.filter((name) => /^(@xyflow\/|three(\/|$)|motion(\/|$)|framer-motion)/.test(name)),
    ).toEqual([]);
  });

  it('takes every colour from the tokens', () => {
    const literal = /#[0-9a-fA-F]{3,8}\b|\b(?:rgb|rgba|hsl|hsla|oklch)\(/;
    const offenders = files
      .filter((file) => /^components\/(simple|mobile)\/.*\.tsx?$/.test(file))
      .filter((file) => literal.test(readFileSync(resolve(src, file), 'utf8')));
    expect(offenders).toEqual([]);
  });

  it('uses no emoji', () => {
    const offenders = files.filter((file) =>
      /\p{Emoji_Presentation}|️/u.test(readFileSync(resolve(src, file), 'utf8')),
    );
    expect(offenders).toEqual([]);
  });
});
