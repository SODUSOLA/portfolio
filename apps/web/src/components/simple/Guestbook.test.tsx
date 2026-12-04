import { render, screen, within } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { makeSiteData } from '@/test/fixtures';
import { Guestbook } from './Guestbook';

const first = makeSiteData().guestbook[0]!;
const second = {
  id: '00000000-0000-4000-8000-000000000002',
  name: 'Grace',
  message: 'Line one\nLine two',
  createdAt: '2025-01-15T09:00:00.000Z',
};

const notes = () => within(screen.getByRole('list', { name: 'Notes' })).getAllByRole('listitem');

describe('simple view guestbook', () => {
  it('lists the approved notes in the order sent, with name and date', () => {
    render(<Guestbook entries={[first, second]} />);
    expect(screen.getByRole('region', { name: 'Guestbook' }).id).toBe('guestbook');
    expect(notes()).toHaveLength(2);
    expect(notes()[0]!.textContent).toContain('Ada · 1 Feb 2025');
    expect(notes()[1]!.textContent).toContain('Grace · 15 Jan 2025');
    expect(notes()[1]!.querySelector('time')?.getAttribute('datetime')).toBe(second.createdAt);
  });

  it('shows a visitor’s markup as text and keeps their line breaks', () => {
    render(<Guestbook entries={[first, second]} />);
    expect(notes()[0]!.textContent).toContain('Lovely site <b>hi</b>');
    expect(notes()[0]!.querySelector('b')).toBeNull();
    const message = notes()[1]!.querySelector('p')!;
    expect(message.textContent).toBe('Line one\nLine two');
    expect(message.className).toContain('whitespace-pre-line');
  });

  it('says so when there are none yet, and still offers the form', () => {
    render(<Guestbook entries={[]} />);
    expect(screen.queryByRole('list', { name: 'Notes' })).toBeNull();
    expect(screen.getByText('No notes yet. Be the first to say hi!')).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Sign the guestbook' })).toBeTruthy();
  });

  it('uses the simple view’s form, not the paper card', () => {
    const { container } = render(<Guestbook entries={[]} />);
    expect(container.querySelector('.card')).toBeNull();
  });
});
