import { act, fireEvent, render, screen, within } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { releases } from '@/test/fixtures';
import { Changelog } from './Changelog';

const items = () => [...document.querySelectorAll<HTMLElement>('[data-release]')];
const folded = () => items().map((item) => item.querySelector('details')!.open);
const release = (version: string) => document.getElementById(`v${version.replaceAll('.', '-')}`)!;
const copyButton = (version: string) =>
  screen.getByRole('button', {
    name: new RegExp(`^Copy link\\s*to version ${version.replaceAll('.', '\\.')}$`),
  });
const announcement = (version: string) => release(version).querySelector('[aria-live="polite"]')!;

const stubClipboard = (writeText: unknown) =>
  Object.defineProperty(navigator, 'clipboard', {
    configurable: true,
    value: writeText ? { writeText } : undefined,
  });

afterEach(() => {
  stubClipboard(undefined);
  window.location.hash = '';
  vi.useRealTimers();
});

describe('Changelog', () => {
  it('opens with the note and links to the two formats it follows', () => {
    render(<Changelog releases={releases} />);
    const text = screen.getByRole('region', { name: 'Career Changelog' }).textContent;
    expect(text).toContain('This changelog is a small experiment: my career, written like');
    expect(text).toContain('Version rule: Major = new role or phase.');
    expect(text).toContain('Patch = certificate.');
    expect(screen.getByRole('link', { name: /^Keep a Changelog/ }).getAttribute('href')).toBe(
      'https://keepachangelog.com',
    );
    expect(screen.getByRole('link', { name: /^Semantic Versioning/ }).getAttribute('href')).toBe(
      'https://semver.org',
    );
  });

  it('keeps the newest-first order it is given, with version, title and date in each heading', () => {
    render(<Changelog releases={releases} />);
    expect(
      screen.getAllByRole('heading', { level: 3 }).map((heading) => heading.textContent),
    ).toEqual([
      '2.0.0 - New role (28 Jun 2026)',
      '1.1.0 - A project (Sep 2025)',
      '1.0.1 (2025)',
      '1.0.0 - First release (2024)',
    ]);
  });

  it('starts with the latest three unfolded', () => {
    render(<Changelog releases={releases} />);
    expect(folded()).toEqual([true, true, true, false]);
  });

  it('shows only the subsections that have something in them', () => {
    render(<Changelog releases={releases} />);
    const subsections = (version: string) =>
      within(release(version))
        .getAllByRole('heading', { level: 4 })
        .map((heading) => heading.textContent);
    expect(subsections('2.0.0')).toEqual(['Added', 'Changed', 'Deprecated', 'Removed', 'Fixed']);
    expect(subsections('1.1.0')).toEqual(['Added']);
    expect(subsections('1.0.1')).toEqual(['Fixed']);
  });

  it('gives each release an anchor that its heading links to', () => {
    render(<Changelog releases={releases} />);
    expect(items().map((item) => item.id)).toEqual(['v2-0-0', 'v1-1-0', 'v1-0-1', 'v1-0-0']);
    for (const item of items()) {
      expect(within(item).getByRole('heading', { level: 3 }).querySelector('a')!.hash).toBe(
        `#${item.id}`,
      );
    }
  });

  it('unfolds the release the address points at, on arrival and later', () => {
    window.location.hash = '#v1-0-0';
    render(<Changelog releases={releases} />);
    expect(folded()).toEqual([true, true, true, true]);

    const first = release('2.0.0').querySelector('details')!;
    first.open = false;
    window.location.hash = '#v2-0-0';
    fireEvent(window, new HashChangeEvent('hashchange'));
    expect(first.open).toBe(true);
  });

  it('puts what is unreleased on top, undated, unfolded besides the latest three', () => {
    const unreleased = {
      ...releases[0]!,
      version: 'Unreleased',
      date: undefined,
      title: undefined,
    };
    render(<Changelog releases={[unreleased, ...releases]} />);
    const entry = document.getElementById('unreleased')!;
    const heading = within(entry).getByRole('heading', { level: 3 });
    expect(heading.textContent).toBe('Unreleased');
    expect(entry.querySelector('time')).toBeNull();
    expect(heading.querySelector('a')!.hash).toBe('#unreleased');
    expect(entry.querySelector('summary')!.textContent).toBe('Changes not yet released');
    expect(
      within(entry).getByRole('button', { name: /^Copy link\s*to the unreleased changes$/ }),
    ).toBeTruthy();
    expect(folded()).toEqual([true, true, true, true, false]);
  });

  it('is not there at all without releases', () => {
    const { container } = render(<Changelog releases={[]} />);
    expect(container.innerHTML).toBe('');
  });
});

describe('Copy link', () => {
  it('copies the address of the release and says so politely, then clears the message', async () => {
    vi.useFakeTimers();
    const writeText = vi.fn().mockResolvedValue(undefined);
    stubClipboard(writeText);
    render(<Changelog releases={releases} />);
    expect(announcement('1.1.0').textContent).toBe('');

    await act(async () => void fireEvent.click(copyButton('1.1.0')));
    expect(writeText).toHaveBeenCalledWith(`${window.location.origin}/#v1-1-0`);
    expect(announcement('1.1.0').textContent).toBe('Link copied to version 1.1.0');
    expect(announcement('2.0.0').textContent).toBe('');

    act(() => void vi.advanceTimersByTime(4000));
    expect(announcement('1.1.0').textContent).toBe('');
  });

  it.each([
    ['there is no Clipboard API', undefined],
    ['the browser refuses', vi.fn().mockRejectedValue(new Error('denied'))],
  ])('shows the link, selected, when %s', async (_why, writeText) => {
    stubClipboard(writeText);
    render(<Changelog releases={releases} />);
    await act(async () => void fireEvent.click(copyButton('2.0.0')));

    const field = screen.getByRole<HTMLInputElement>('textbox', { name: 'Link to version 2.0.0' });
    expect(field.value).toBe(`${window.location.origin}/#v2-0-0`);
    expect(document.activeElement).toBe(field);
    expect([field.selectionStart, field.selectionEnd]).toEqual([0, field.value.length]);
    expect(announcement('2.0.0').textContent).toBe('Copy this link:');
  });
});
