import { render, screen, within } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { makeSiteData } from '@/test/fixtures';
import { Experience } from './Experience';

const { experience } = makeSiteData();

const section = () => screen.getByRole('region', { name: 'Experience' });
const dates = () => screen.getAllByTestId('dates').map((line) => line.textContent);

describe('Experience', () => {
  it('lists each role with its organisation, dates and bullets, in the order given', () => {
    render(<Experience entries={experience} />);
    expect(
      within(section())
        .getAllByRole('heading', { level: 3 })
        .map((heading) => heading.textContent),
    ).toEqual(['Backend Engineer', 'Data Analyst']);
    expect(within(section()).getByText('Acme')).toBeTruthy();
    expect(within(section()).getByText('Built APIs')).toBeTruthy();
    expect(dates()).toEqual(['Jan 2024 – Present', '2023 – Jan 2024']);
    expect(section().querySelector('time')?.getAttribute('datetime')).toBe('2024-01');
  });

  it('writes a role that began and ended in the same year as that year', () => {
    render(<Experience entries={[{ ...experience[0]!, start: '2025', end: '2025' }]} />);
    expect(dates()).toEqual(['2025']);
  });

  it('is not there at all without entries', () => {
    const { container } = render(<Experience entries={[]} />);
    expect(container.innerHTML).toBe('');
  });
});
