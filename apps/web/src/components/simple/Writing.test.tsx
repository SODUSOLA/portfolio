import { render, screen, within } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { backendProject, makeSiteData } from '@/test/fixtures';
import { Writing } from './Writing';

const { posts } = makeSiteData();

const renderList = (list = posts) => render(<Writing posts={list} projects={[backendProject]} />);

const rows = () => within(screen.getByRole('region', { name: 'Writing' })).getAllByRole('listitem');

describe('Writing', () => {
  it('lists every post in the order the API sends them, newest first', () => {
    renderList();
    expect(rows().map((row) => row.querySelector('time')?.getAttribute('datetime'))).toEqual(
      posts.map((post) => post.publishedAt),
    );
    expect(rows()).toHaveLength(posts.length);
  });

  it('gives each post its date, a titled link that opens in a new tab, and its source', () => {
    renderList();
    const first = within(rows()[0]!);
    expect(first.getByText('14 Mar 2025')).toBeTruthy();
    const link = first.getByRole('link', { name: /^A Medium article\s*\(opens in a new tab\)$/ });
    expect(link.getAttribute('href')).toBe('https://medium.com/@example/a');
    expect(link.getAttribute('target')).toBe('_blank');
    expect(link.getAttribute('rel')).toBe('noopener noreferrer');
    expect(link.querySelector('svg')?.getAttribute('aria-hidden')).toBe('true');
    expect(rows().map((row) => row.lastElementChild?.textContent)).toEqual([
      'Source: Medium',
      'Source: LinkedIn',
      'Source: X',
      'Source: Reddit',
    ]);
  });

  it('tags a post with its related project by title, and only a project that exists', () => {
    const [first, second] = posts;
    renderList([
      { ...first!, relatedProject: backendProject.slug },
      { ...second!, relatedProject: 'gone' },
    ]);
    expect(rows()[0]!.textContent).toContain(`Related project: ${backendProject.title}`);
    expect(rows()[1]!.textContent).not.toContain('Related project');
  });

  it('is not there at all without posts', () => {
    const { container } = renderList([]);
    expect(container.innerHTML).toBe('');
  });
});
