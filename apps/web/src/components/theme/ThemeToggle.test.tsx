import { fireEvent, render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { ThemeSync, themeInitScript } from './theme';
import { ThemeToggle } from './ThemeToggle';

const html = document.documentElement;

function renderToggle() {
  return render(
    <>
      <ThemeSync />
      <ThemeToggle />
    </>,
  );
}

describe('ThemeToggle', () => {
  it('starts on System, with no override on <html>', () => {
    renderToggle();
    expect(screen.getByRole('button', { name: 'System' }).getAttribute('aria-pressed')).toBe(
      'true',
    );
    expect(html.dataset.theme).toBeUndefined();
  });

  it('Dark and Light override the system theme and are remembered', () => {
    renderToggle();
    fireEvent.click(screen.getByRole('button', { name: 'Dark' }));
    expect(html.dataset.theme).toBe('dark');
    expect(window.localStorage.getItem('portfolio:theme')).toBe('dark');
    expect(screen.getByRole('button', { name: 'Dark' }).getAttribute('aria-pressed')).toBe('true');

    fireEvent.click(screen.getByRole('button', { name: 'Light' }));
    expect(html.dataset.theme).toBe('light');
  });

  it('picking System again removes the override', () => {
    renderToggle();
    fireEvent.click(screen.getByRole('button', { name: 'Dark' }));
    fireEvent.click(screen.getByRole('button', { name: 'System' }));
    expect(html.dataset.theme).toBeUndefined();
    expect(window.localStorage.getItem('portfolio:theme')).toBe('system');
  });

  it('restores a saved choice on load', () => {
    window.localStorage.setItem('portfolio:theme', 'dark');
    renderToggle();
    expect(html.dataset.theme).toBe('dark');
    expect(screen.getByRole('button', { name: 'Dark' }).getAttribute('aria-pressed')).toBe('true');
  });

  it('ignores a corrupted saved value', () => {
    window.localStorage.setItem('portfolio:theme', 'neon');
    renderToggle();
    expect(screen.getByRole('button', { name: 'System' }).getAttribute('aria-pressed')).toBe(
      'true',
    );
    expect(html.dataset.theme).toBeUndefined();
  });
});

describe('themeInitScript (runs before first paint)', () => {
  it('applies a saved override', () => {
    window.localStorage.setItem('portfolio:theme', 'dark');
    new Function(themeInitScript)();
    expect(html.dataset.theme).toBe('dark');
  });

  it('does nothing for "system", unknown values, or when storage throws', () => {
    window.localStorage.setItem('portfolio:theme', 'system');
    new Function(themeInitScript)();
    expect(html.dataset.theme).toBeUndefined();

    window.localStorage.setItem('portfolio:theme', '<script>');
    new Function(themeInitScript)();
    expect(html.dataset.theme).toBeUndefined();
  });
});
