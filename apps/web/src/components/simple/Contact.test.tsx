import { render, screen, within } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { profile } from '@/test/fixtures';
import { Contact } from './Contact';

describe('simple view contact', () => {
  it('offers email, LinkedIn and GitHub, in that order, with readable addresses', () => {
    render(<Contact profile={profile} />);
    const region = screen.getByRole('region', { name: 'Contact' });
    expect(region.id).toBe('contact');
    const rows = within(region).getAllByRole('listitem');
    expect(rows.map((row) => row.querySelector('p')?.textContent)).toEqual([
      'Email',
      'LinkedIn',
      'GitHub',
    ]);
    const links = within(region).getAllByRole('link');
    expect(links.map((link) => link.getAttribute('href'))).toEqual([
      'mailto:daniel@example.com',
      profile.links.linkedin,
      profile.links.github,
    ]);
    expect(links[0]!.textContent).toBe('daniel@example.com');
    expect(links[1]!.textContent).toContain('linkedin.com/in/example');
    expect(links[2]!.textContent).toContain('github.com/example');
  });

  it('opens only the outside links in a new tab, and says so', () => {
    render(<Contact profile={profile} />);
    const [email, linkedin, github] = screen.getAllByRole('link');
    expect(email!.hasAttribute('target')).toBe(false);
    for (const link of [linkedin!, github!]) {
      expect(link.getAttribute('target')).toBe('_blank');
      expect(link.getAttribute('rel')).toBe('noopener noreferrer');
      expect(link.textContent).toContain('(opens in a new tab)');
    }
  });

  it('lists nothing else, even when the profile has more links', () => {
    render(<Contact profile={profile} />);
    expect(screen.queryByText(/medium/i)).toBeNull();
  });
});
