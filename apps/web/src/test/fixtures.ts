import type { ChangelogRelease, FollowAlong, Profile, Project } from '@portfolio/shared';
import type { SiteData } from '@/lib/api';

export const profile: Profile = {
  name: 'Oluwasemilore Odusola',
  preferredName: 'Daniel',
  headline: 'Engineer',
  tagline: 'Combined tagline',
  taglines: { backend: 'Backend tagline', dataScience: 'Data tagline' },
  shortBio: 'Short bio text',
  bio: ['About paragraph one', 'About paragraph two'],
  location: 'Lagos, Nigeria',
  availability: 'Open to work',
  email: 'daniel@example.com',
  resumes: {
    backend: { label: 'Backend Engineering CV', url: '/resumes/backend.pdf' },
    dataScience: { label: 'Data Science CV', url: '/resumes/data.pdf' },
  },
  links: {
    github: 'https://github.com/example',
    linkedin: 'https://linkedin.com/in/example',
    medium: 'https://medium.com/@example',
  },
  tags: ['APIs', 'Data'],
  techChips: ['TypeScript', 'Python'],
  interests: [],
  socials: [],
  education: {
    school: 'University of Lagos',
    degree: 'B.Sc. Data Science',
    period: 'Expected 2028',
  },
};

export const backendProject: Project = {
  slug: 'api-thing',
  title: 'API Thing',
  summary: 'A backend project',
  problem: 'Backend problem text',
  role: 'Backend role text',
  outcome: 'Backend outcome text',
  status: 'live',
  stack: ['Node.js', 'PostgreSQL'],
  links: { github: 'https://github.com/example/api-thing', live: 'https://api-thing.example.com' },
  tracks: ['backend'],
};

export const dataProject: Project = {
  slug: 'data-thing',
  title: 'Data Thing',
  summary: 'A data project',
  problem: 'Data problem text',
  outcome: 'Data outcome text',
  status: 'completed',
  stack: ['Python', 'Pandas'],
  links: {},
  tracks: ['data'],
};

/** An example only: the real content file has no follow-alongs yet. */
export const followAlong: FollowAlong = {
  slug: 'example-tutorial',
  title: 'Example tutorial',
  description: 'What was built by following along',
  tags: ['Python', 'CLI'],
  original: { author: 'Original Author', url: 'https://example.com/tutorial' },
  repo: 'https://github.com/example/example-tutorial',
};

const nothing = { added: [], changed: [], deprecated: [], removed: [], fixed: [] };

/** Made-up releases, newest first, with each precision a date can have. */
export const releases: ChangelogRelease[] = [
  {
    version: '2.0.0',
    date: '2026-06-28',
    title: 'New role',
    added: ['Added line'],
    changed: ['Changed line'],
    deprecated: ['Deprecated line'],
    removed: ['Removed line'],
    fixed: ['Fixed line'],
  },
  { ...nothing, version: '1.1.0', date: '2025-09', title: 'A project', added: ['A thing'] },
  { ...nothing, version: '1.0.1', date: '2025', fixed: ['A small thing'] },
  { ...nothing, version: '1.0.0', date: '2024', title: 'First release', added: ['The start'] },
];

export function makeSiteData(overrides: Partial<SiteData> = {}): SiteData {
  return {
    profile,
    projects: [backendProject, dataProject],
    experience: [
      {
        id: 'backend-job',
        role: 'Backend Engineer',
        org: 'Acme',
        start: '2024-01',
        end: null,
        bullets: ['Built APIs'],
        tracks: ['backend'],
      },
      {
        id: 'data-job',
        role: 'Data Analyst',
        org: 'Globex',
        start: '2023',
        end: '2024-01',
        bullets: ['Analysed things'],
        tracks: ['data'],
      },
    ],
    skills: [
      { category: 'Languages', skills: ['TypeScript', 'Python'] },
      { category: 'Backend', skills: ['Node.js'], tracks: ['backend'] },
      { category: 'Data & ML', skills: ['Pandas'], tracks: ['data'] },
    ],
    achievements: [
      {
        id: 'hack',
        title: 'Hackathon win',
        issuer: 'Org',
        year: 2026,
        description: 'Won it',
      },
    ],
    certifications: [
      {
        id: 'cert',
        title: 'Cloud Cert',
        issuer: 'Cloud Co',
        year: 2025,
        image: '/certificates/x.png',
        credentialUrl: 'https://example.com/credential',
        tracks: ['backend'],
      },
    ],
    posts: [
      {
        title: 'A Medium article',
        url: 'https://medium.com/@example/a',
        source: 'medium',
        publishedAt: '2025-03-14T10:00:00.000Z',
      },
      {
        title: 'A LinkedIn post',
        url: 'https://www.linkedin.com/posts/b',
        source: 'linkedin',
        publishedAt: '2025-01-02T00:00:00.000Z',
      },
      {
        title: 'A post on X',
        url: 'https://x.com/example/status/1',
        source: 'x',
        publishedAt: '2024-12-02T00:00:00.000Z',
      },
      {
        title: 'A Reddit post',
        url: 'https://www.reddit.com/r/example/comments/abc/',
        source: 'reddit',
        publishedAt: '2024-11-02T00:00:00.000Z',
      },
    ],
    followalongs: [],
    changelog: [],
    guestbook: [
      {
        id: '00000000-0000-4000-8000-000000000001',
        name: 'Ada',
        message: 'Lovely site <b>hi</b>',
        createdAt: '2025-02-01T09:00:00.000Z',
      },
    ],
    ...overrides,
  };
}
