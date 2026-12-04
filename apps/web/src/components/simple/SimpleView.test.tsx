import type { Profile } from '@portfolio/shared';
import { fireEvent, render, screen, within } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import {
  backendProject,
  dataProject,
  followAlong,
  makeSiteData,
  profile,
  releases,
} from '@/test/fixtures';
import { SimpleView } from './SimpleView';

const renderView = (
  extra: Partial<Profile> = {},
  {
    posts = makeSiteData().posts,
    followalongs = [followAlong],
    experience = makeSiteData().experience,
    changelog = releases,
    guestbook = makeSiteData().guestbook,
  } = {},
) =>
  render(
    <SimpleView
      profile={{ ...profile, ...extra }}
      projects={[backendProject, dataProject]}
      experience={experience}
      skills={makeSiteData().skills}
      certifications={makeSiteData().certifications}
      posts={posts}
      followalongs={followalongs}
      changelog={changelog}
      guestbook={guestbook}
    />,
  );

const sectionIds = () => [...document.querySelectorAll('main > section[id]')].map((s) => s.id);
const navTargets = () =>
  within(screen.getByRole('navigation', { name: 'Sections' }))
    .getAllByRole('link')
    .map((link) => link.getAttribute('href'));

const hero = () => screen.getByRole('region', { name: profile.name });

describe('SimpleView page', () => {
  it('has a header, a section nav, main content and a footer with only the copyright', () => {
    renderView();
    expect(screen.getByRole('banner')).toBeTruthy();
    expect(screen.getByRole('navigation', { name: 'Sections' })).toBeTruthy();
    expect(screen.getByRole('main').id).toBe('main');
    expect(screen.getByRole('contentinfo').textContent).toBe(
      `© ${new Date().getFullYear()} ${profile.name}`,
    );
  });
});

describe('sections that can be empty', () => {
  it('shows the sections in the order of the amendment, with a link to those that have one', () => {
    renderView();
    expect(sectionIds()).toEqual([
      'projects',
      'experience',
      'skills',
      'certifications',
      'writing',
      'followalongs',
      'changelog',
      'guestbook',
      'contact',
    ]);
    // Every link in the header has somewhere to land.
    for (const href of navTargets())
      expect(document.querySelector(`section${href}`)).not.toBeNull();
    expect(navTargets()).toContain('#changelog');
    expect(navTargets()).toContain('#experience');
    expect(navTargets()).toContain('#writing');
    expect(navTargets()).toContain('#followalongs');
  });

  it('hides the whole follow-alongs section and its link when there are none', () => {
    renderView({}, { followalongs: [] });
    expect(sectionIds()).not.toContain('followalongs');
    expect(navTargets()).not.toContain('#followalongs');
    expect(screen.queryByText('Follow-alongs')).toBeNull();
  });

  it('does the same for writing when there are no posts', () => {
    renderView({}, { posts: [] });
    expect(sectionIds()).not.toContain('writing');
    expect(navTargets()).not.toContain('#writing');
  });
});

describe('guestbook and contact', () => {
  it('stay on the page with no notes yet and every other section empty', () => {
    renderView({}, { posts: [], followalongs: [], experience: [], changelog: [], guestbook: [] });
    expect(sectionIds()).toEqual(['projects', 'skills', 'certifications', 'guestbook', 'contact']);
    expect(navTargets()).toEqual(['#projects', '#guestbook', '#contact']);
  });
});

describe('changelog without releases', () => {
  it('loses its section and its link', () => {
    renderView({}, { changelog: [] });
    expect(sectionIds()).not.toContain('changelog');
    expect(navTargets()).not.toContain('#changelog');
  });
});

describe('experience without entries', () => {
  it('loses its section and its link', () => {
    renderView({}, { experience: [] });
    expect(sectionIds()).not.toContain('experience');
    expect(navTargets()).not.toContain('#experience');
  });
});

describe('hero', () => {
  it('shows the initials, name, headline and short bio', () => {
    renderView();
    expect(within(hero()).getByTestId('avatar').textContent).toBe('OO');
    expect(within(hero()).getByRole('heading', { level: 1, name: profile.name })).toBeTruthy();
    expect(within(hero()).getByTestId('headline').textContent).toBe('Engineer');
    expect(within(hero()).getByText('Short bio text')).toBeTruthy();
  });

  it('leaves out a headline that is still a TODO', () => {
    renderView({ headline: 'TODO: headline' });
    expect(within(hero()).queryByTestId('headline')).toBeNull();
    expect(screen.queryByText(/TODO/)).toBeNull();
  });

  it('shows the combined tagline, whatever track the canvas has chosen', () => {
    window.localStorage.setItem('portfolio:track', 'data');
    renderView();
    expect(screen.getByTestId('tagline').textContent).toBe('Combined tagline');
    expect(screen.queryByRole('group', { name: 'Portfolio track' })).toBeNull();
  });

  it('shows the interests line only when there are interests', () => {
    const first = renderView({ interests: [] });
    expect(screen.queryByTestId('interests')).toBeNull();
    first.unmount();

    renderView({ interests: ['Chess', 'Running'] });
    const line = screen.getByTestId('interests');
    expect(line.textContent).toBe('Interests: Chess, Running');
    expect(line.className).toContain('border-y'); // the two thin rules
  });

  it('orders the icon links GitHub, LinkedIn, Email, Medium and names each one', () => {
    renderView({
      socials: [
        { label: 'Medium', url: 'https://medium.com/@me', icon: 'medium' },
        { label: 'LinkedIn', url: 'https://linkedin.com/in/me', icon: 'linkedin' },
        { label: 'GitHub', url: 'https://github.com/me', icon: 'github' },
      ],
    });
    const links = within(screen.getByRole('list', { name: 'Find me online' })).getAllByRole('link');
    expect(links.map((link) => link.getAttribute('aria-label'))).toEqual([
      'GitHub',
      'LinkedIn',
      'Email',
      'Medium',
    ]);
    expect(links[2]!.getAttribute('href')).toBe(`mailto:${profile.email}`);
    expect(links[2]!.hasAttribute('target')).toBe(false);
    expect(links[0]!.getAttribute('rel')).toBe('noopener noreferrer');
    for (const link of links) {
      expect(link.querySelector('svg')?.getAttribute('aria-hidden')).toBe('true');
    }
  });

  it('keeps the email link when there are no socials, and adds no empty Medium icon', () => {
    renderView({ socials: [] });
    const links = within(screen.getByRole('list', { name: 'Find me online' })).getAllByRole('link');
    expect(links.map((link) => link.getAttribute('aria-label'))).toEqual(['Email']);
  });

  it('has one CV drop-down with both downloads', () => {
    renderView();
    const cvLinks = () => within(hero()).queryAllByRole('link', { name: /^Download .* CV$/ });
    expect(cvLinks()).toHaveLength(0);
    fireEvent.click(within(hero()).getByRole('button', { name: /Download CV/ }));
    expect(cvLinks().map((link) => [link.textContent, link.getAttribute('href')])).toEqual([
      ['Download Backend CV', '/resumes/backend.pdf'],
      ['Download Data Science CV', '/resumes/data.pdf'],
    ]);
    expect(cvLinks().every((link) => link.hasAttribute('download'))).toBe(true);
  });
});
