import { fireEvent, render, screen, within } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { makeSiteData } from '@/test/fixtures';
import { Certifications } from './Certifications';

const [certificate] = makeSiteData().certifications;
const unpictured = { id: 'plain', title: 'Plain Cert', issuer: 'School' };

const thumbnail = () =>
  screen.getByRole('button', { name: `View the full ${certificate!.title} certificate` });
const dialog = () => screen.queryByRole('dialog');
const open = () => {
  fireEvent.click(thumbnail());
  return screen.getByRole('dialog', { name: certificate!.title });
};

describe('Certifications', () => {
  it('lists title, issuer, year and the credential link', () => {
    render(<Certifications certifications={[certificate!, unpictured]} />);
    const [first, second] = within(
      screen.getByRole('region', { name: 'Certifications' }),
    ).getAllByRole('listitem');
    expect(first!.textContent).toContain('Cloud Co · 2025');
    expect(
      within(first!)
        .getByRole('link', { name: /^View credential/ })
        .getAttribute('href'),
    ).toBe(certificate!.credentialUrl);
    expect(second!.textContent).toBe('Plain CertSchool');
    expect(within(second!).queryByRole('button')).toBeNull();
  });

  it('shows a small lazy thumbnail', () => {
    render(<Certifications certifications={[certificate!]} />);
    const image = thumbnail().querySelector('img')!;
    expect(image.getAttribute('loading')).toBe('lazy');
    expect(image.getAttribute('sizes')).toBe('112px');
    expect(thumbnail().getAttribute('aria-haspopup')).toBe('dialog');
  });

  it('serves a picture hosted elsewhere as it is', () => {
    const remote = 'https://images.example.com/badge.png';
    render(<Certifications certifications={[{ ...certificate!, image: remote }]} />);
    expect(thumbnail().querySelector('img')!.getAttribute('src')).toBe(remote);
  });

  it('opens the full image in a dialog named after the certificate', () => {
    render(<Certifications certifications={[certificate!]} />);
    expect(dialog()).toBeNull();
    const image = within(open()).getByRole('img', { name: `${certificate!.title} certificate` });
    expect(image.getAttribute('src')).toBe(certificate!.image);
  });

  it('closes with its button and returns the focus to the thumbnail', () => {
    render(<Certifications certifications={[certificate!]} />);
    fireEvent.click(within(open()).getByRole('button', { name: 'Close' }));
    expect(dialog()).toBeNull();
    expect(document.activeElement).toBe(thumbnail());
  });

  it('closes on a click outside its contents, not inside them', () => {
    render(<Certifications certifications={[certificate!]} />);
    const box = open();
    fireEvent.click(within(box).getByRole('img'));
    expect(dialog()).toBeTruthy();
    fireEvent.click(box);
    expect(dialog()).toBeNull();
  });

  it('tidies up when the browser closes it, as it does on Escape', () => {
    render(<Certifications certifications={[certificate!]} />);
    const box = open() as HTMLDialogElement;
    fireEvent(box, new Event('close'));
    expect(box.querySelector('img')).toBeNull();
    expect(document.activeElement).toBe(thumbnail());
  });

  it('is not there at all without certifications', () => {
    const { container } = render(<Certifications certifications={[]} />);
    expect(container.innerHTML).toBe('');
  });
});
