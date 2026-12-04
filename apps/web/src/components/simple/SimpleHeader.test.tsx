import { fireEvent, render, screen, within } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { profile } from '@/test/fixtures';
import { SimpleHeader } from './SimpleHeader';

const renderHeader = () => render(<SimpleHeader name={profile.name} resumes={profile.resumes} />);

const button = (name: string) => screen.getByRole('button', { name });
const expanded = (name: string) => button(name).getAttribute('aria-expanded');
const menu = () => document.getElementById('simple-menu')!;
const nav = () => screen.getByRole('navigation', { name: 'Sections' });

describe('SimpleHeader', () => {
  it('links the name to the top and lists the sections in order', () => {
    renderHeader();
    expect(screen.getByRole('link', { name: profile.name }).getAttribute('href')).toBe('#top');
    expect(
      within(nav())
        .getAllByRole('link')
        .map((link) => [link.textContent, link.getAttribute('href')]),
    ).toEqual([
      ['Projects', '#projects'],
      ['Experience', '#experience'],
      ['Writing', '#writing'],
      ['Follow-alongs', '#followalongs'],
      ['Changelog', '#changelog'],
      ['Guestbook', '#guestbook'],
      ['Contact', '#contact'],
    ]);
  });

  it('leaves out the links to empty sections', () => {
    render(
      <SimpleHeader
        name={profile.name}
        resumes={profile.resumes}
        empty={['writing', 'followalongs']}
      />,
    );
    expect(
      within(nav())
        .getAllByRole('link')
        .map((link) => link.textContent),
    ).toEqual(['Projects', 'Experience', 'Changelog', 'Guestbook', 'Contact']);
  });

  describe('menu button (narrow screens)', () => {
    it('opens and closes the menu', () => {
      renderHeader();
      expect(button('Menu').getAttribute('aria-controls')).toBe('simple-menu');
      expect(expanded('Menu')).toBe('false');
      expect(menu().classList.contains('hidden')).toBe(true);

      fireEvent.click(button('Menu'));
      expect(expanded('Menu')).toBe('true');
      expect(menu().classList.contains('hidden')).toBe(false);

      fireEvent.click(button('Menu'));
      expect(expanded('Menu')).toBe('false');
    });

    it('closes on Escape from inside and puts focus back on the button', () => {
      renderHeader();
      fireEvent.click(button('Menu'));
      const link = within(nav()).getByRole('link', { name: 'Writing' });
      link.focus();
      fireEvent.keyDown(link, { key: 'Escape' });
      expect(expanded('Menu')).toBe('false');
      expect(document.activeElement).toBe(button('Menu'));
    });

    it('closes once a section is chosen', () => {
      renderHeader();
      fireEvent.click(button('Menu'));
      fireEvent.click(within(nav()).getByRole('link', { name: 'Contact' }));
      expect(expanded('Menu')).toBe('false');
    });
  });

  describe('Resume menu', () => {
    const cvLinks = () => screen.queryAllByRole('link', { name: /^Download .* CV$/ });
    const resumeButton = () => screen.getByRole('button', { name: /Resume/ });

    it('shows the two CVs only when open', () => {
      renderHeader();
      expect(cvLinks()).toHaveLength(0);
      fireEvent.click(resumeButton());
      expect(resumeButton().getAttribute('aria-expanded')).toBe('true');
      expect(cvLinks().map((link) => [link.textContent, link.getAttribute('href')])).toEqual([
        ['Download Backend CV', '/resumes/backend.pdf'],
        ['Download Data Science CV', '/resumes/data.pdf'],
      ]);
      expect(cvLinks().every((link) => link.hasAttribute('download'))).toBe(true);
    });

    it('opens when a mouse comes over it and closes when it leaves', () => {
      renderHeader();
      const mouse = { pointerType: 'mouse' };
      fireEvent.pointerOver(resumeButton(), mouse);
      expect(cvLinks()).toHaveLength(2);
      // Moving down onto a link stays inside; a click on the button does not shut it either.
      fireEvent.pointerOut(resumeButton(), { ...mouse, relatedTarget: cvLinks()[0] });
      fireEvent.click(resumeButton());
      expect(cvLinks()).toHaveLength(2);
      fireEvent.pointerOut(resumeButton(), { ...mouse, relatedTarget: document.body });
      expect(cvLinks()).toHaveLength(0);
    });

    it('leaves a finger to tap it open and shut', () => {
      renderHeader();
      const touch = { pointerType: 'touch' };
      fireEvent.pointerOver(resumeButton(), touch);
      expect(cvLinks()).toHaveLength(0);
      fireEvent.click(resumeButton());
      expect(cvLinks()).toHaveLength(2);
      fireEvent.pointerOut(resumeButton(), { ...touch, relatedTarget: document.body });
      expect(cvLinks()).toHaveLength(2);
      fireEvent.click(resumeButton());
      expect(cvLinks()).toHaveLength(0);
    });

    it('closes on Escape, focuses its button and leaves the menu around it open', () => {
      renderHeader();
      fireEvent.click(button('Menu'));
      fireEvent.click(resumeButton());
      fireEvent.keyDown(cvLinks()[1]!, { key: 'Escape' });
      expect(cvLinks()).toHaveLength(0);
      expect(document.activeElement).toBe(resumeButton());
      expect(expanded('Menu')).toBe('true');
      // A second Escape then closes the menu.
      fireEvent.keyDown(resumeButton(), { key: 'Escape' });
      expect(expanded('Menu')).toBe('false');
    });

    it('takes the focus when clicked, so Escape works even where clicking does not focus', () => {
      renderHeader();
      fireEvent.click(resumeButton());
      expect(document.activeElement).toBe(resumeButton());
      fireEvent.click(button('Menu'));
      expect(document.activeElement).toBe(button('Menu'));
    });

    it('closes when the pointer or the focus goes elsewhere', () => {
      renderHeader();
      fireEvent.click(resumeButton());
      fireEvent.pointerDown(document.body);
      expect(cvLinks()).toHaveLength(0);

      fireEvent.click(resumeButton());
      fireEvent.focusIn(button('Menu'));
      expect(cvLinks()).toHaveLength(0);
    });

    it('stays open while the focus moves within it', () => {
      renderHeader();
      fireEvent.click(resumeButton());
      fireEvent.focusIn(cvLinks()[0]!);
      expect(cvLinks()).toHaveLength(2);
    });
  });

  it('has no track picker', () => {
    renderHeader();
    expect(screen.queryByRole('group', { name: 'Portfolio track' })).toBeNull();
  });

  it('has the dark mode control', () => {
    renderHeader();
    fireEvent.click(button('Dark'));
    expect(window.localStorage.getItem('portfolio:theme')).toBe('dark');
  });

  it('"3D view" is only where the canvas is available, and goes back to it', () => {
    window.localStorage.setItem('portfolio:view', 'simple');
    renderHeader();
    expect(button('3D view').className).toMatch(/\bhidden\b.*canvas-capable:block/);
    fireEvent.click(button('3D view'));
    expect(window.localStorage.getItem('portfolio:view')).toBe('auto');
  });
});
