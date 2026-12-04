import { describe, expect, it } from 'vitest';
import { safeEqual } from './admin-auth.js';

describe('safeEqual', () => {
  it('is true only for identical strings', () => {
    expect(safeEqual('secret-key', 'secret-key')).toBe(true);
    expect(safeEqual('secret-key', 'secret-kez')).toBe(false);
  });

  it('handles different lengths without throwing (timingSafeEqual alone would)', () => {
    expect(safeEqual('short', 'a-much-longer-value')).toBe(false);
    expect(safeEqual('', 'x')).toBe(false);
    expect(safeEqual('', '')).toBe(true);
  });

  it('treats unicode and prefixes correctly', () => {
    expect(safeEqual('clé-🔑', 'clé-🔑')).toBe(true);
    expect(safeEqual('abc', 'abcd')).toBe(false);
  });
});
