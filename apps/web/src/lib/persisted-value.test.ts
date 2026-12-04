import { act, renderHook } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { usePersistedValue } from './persisted-value';

const CHOICES = ['a', 'b'] as const;

describe('usePersistedValue', () => {
  afterEach(() => vi.restoreAllMocks());

  it('falls back, stores valid values, and ignores invalid stored ones', () => {
    window.localStorage.setItem('portfolio:k', 'zzz');
    const { result } = renderHook(() => usePersistedValue('k', CHOICES, 'a'));
    expect(result.current[0]).toBe('a');

    act(() => result.current[1]('b'));
    expect(result.current[0]).toBe('b');
    expect(window.localStorage.getItem('portfolio:k')).toBe('b');
  });

  it('does not resurrect a value after localStorage is cleared', () => {
    const { result, unmount } = renderHook(() => usePersistedValue('k2', CHOICES, 'a'));
    act(() => result.current[1]('b'));
    unmount();

    window.localStorage.clear();
    const again = renderHook(() => usePersistedValue('k2', CHOICES, 'a'));
    expect(again.result.current[0]).toBe('a');
  });

  it('keeps working in memory when localStorage is blocked (e.g. Safari private mode)', () => {
    vi.spyOn(Storage.prototype, 'getItem').mockImplementation(() => {
      throw new Error('blocked');
    });
    vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => {
      throw new Error('blocked');
    });
    const { result } = renderHook(() => usePersistedValue('k3', CHOICES, 'a'));
    act(() => result.current[1]('b'));
    expect(result.current[0]).toBe('b');
  });

  it('keeps two components using the same key in sync', () => {
    const one = renderHook(() => usePersistedValue('k4', CHOICES, 'a'));
    const two = renderHook(() => usePersistedValue('k4', CHOICES, 'a'));
    act(() => one.result.current[1]('b'));
    expect(two.result.current[0]).toBe('b');
  });
});
