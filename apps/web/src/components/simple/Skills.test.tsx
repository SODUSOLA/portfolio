import { render, screen, within } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { makeSiteData } from '@/test/fixtures';
import { Skills } from './Skills';

const { skills } = makeSiteData();

describe('Skills', () => {
  it('groups every skill under its category', () => {
    render(<Skills categories={skills} />);
    for (const { category, skills: names } of skills) {
      expect(screen.getByRole('heading', { level: 3, name: category })).toBeTruthy();
      expect(
        within(screen.getByRole('list', { name: category }))
          .getAllByRole('listitem')
          .map((tag) => tag.textContent),
      ).toEqual(names);
    }
  });

  it('has nothing to drag', () => {
    const { container } = render(<Skills categories={skills} />);
    expect(container.querySelector('[draggable], button')).toBeNull();
  });

  it('is not there at all without categories', () => {
    const { container } = render(<Skills categories={[]} />);
    expect(container.innerHTML).toBe('');
  });
});
