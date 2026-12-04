import { render, screen, within } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { followAlong } from '@/test/fixtures';
import { FollowAlongs } from './FollowAlongs';

const section = () => screen.getByRole('region', { name: 'Follow-alongs' });

describe('FollowAlongs', () => {
  it('shows a card with title, tags and description', () => {
    render(<FollowAlongs entries={[followAlong]} />);
    const card = within(screen.getByRole('article', { name: followAlong.title }));
    expect(card.getByText(followAlong.description)).toBeTruthy();
    expect(
      within(card.getByRole('list', { name: 'Tags' }))
        .getAllByRole('listitem')
        .map((tag) => tag.textContent),
    ).toEqual(followAlong.tags);
  });

  it('credits the original creator and links to both the original and the copy', () => {
    render(<FollowAlongs entries={[followAlong]} />);
    const original = screen.getByRole('link', {
      name: /^Original Author\s*\(opens in a new tab\)$/,
    });
    expect(original.getAttribute('href')).toBe(followAlong.original.url);
    expect(original.parentElement?.textContent).toMatch(/^Original by Original Author/);
    const repo = screen.getByRole('link', { name: /^My repo\s*\(Example tutorial\)$/ });
    expect(repo.getAttribute('href')).toBe(followAlong.repo);
    expect(repo.getAttribute('rel')).toBe('noopener noreferrer');
  });

  it('keeps the unwritten intro off the page, and shows a written one', () => {
    const first = render(<FollowAlongs entries={[followAlong]} />);
    expect(section().textContent).not.toContain('TODO');
    first.unmount();

    render(<FollowAlongs entries={[followAlong]} intro="Things I built along the way." />);
    expect(within(section()).getByText('Things I built along the way.')).toBeTruthy();
  });

  it('skips the tag list when there are no tags', () => {
    render(<FollowAlongs entries={[{ ...followAlong, tags: [] }]} />);
    expect(screen.queryByRole('list', { name: 'Tags' })).toBeNull();
  });

  it('is not there at all without entries', () => {
    const { container } = render(<FollowAlongs entries={[]} />);
    expect(container.innerHTML).toBe('');
  });
});
