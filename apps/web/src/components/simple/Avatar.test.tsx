import { render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { Avatar, initialsOf } from './Avatar';

describe('initialsOf', () => {
  it.each([
    ['Oluwasemilore Odusola', 'OO'],
    ['Ada King Lovelace', 'AL'], // first and last, not the middle
    ['Ada', 'A'],
    ['  ada   lovelace  ', 'AL'],
    ['Élodie Ọdúsọlá', 'ÉỌ'],
    ['', ''],
  ])('"%s" -> "%s"', (name, initials) => {
    expect(initialsOf(name)).toBe(initials);
  });
});

describe('Avatar', () => {
  it('shows initials worked out from the name when there is no picture', () => {
    render(<Avatar name="Grace Hopper" />);
    const avatar = screen.getByTestId('avatar');
    expect(avatar.textContent).toBe('GH');
    expect(avatar.querySelector('img')).toBeNull();
    // Decoration: the name is written next to it.
    expect(avatar.getAttribute('aria-hidden')).toBe('true');
  });

  it('lays the picture over the initials, so a picture that fails leaves them showing', () => {
    render(<Avatar name="Grace Hopper" imageUrl="/me.png" />);
    const avatar = screen.getByTestId('avatar');
    const image = avatar.querySelector('img')!;
    expect(image.getAttribute('src')).toBe('/me.png');
    // An empty alt is what makes a broken image draw nothing.
    expect(image.getAttribute('alt')).toBe('');
    expect(image.className).toContain('absolute');
    expect(avatar.textContent).toBe('GH');
  });
});
