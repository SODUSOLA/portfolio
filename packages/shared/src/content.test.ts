import { describe, expect, it } from 'vitest';
import {
  changelogReleaseSchema,
  changelogSchema,
  contentSchema,
  diagramSchema,
  followAlongSchema,
  followAlongsSchema,
  experienceEntrySchema,
  manualPostSchema,
  profileSchema,
  projectSchema,
  trackQuerySchema,
} from './content.js';

const validProject = {
  slug: 'example-project',
  title: 'Example Project',
  summary: 'One-liner',
  problem: 'A problem',
  outcome: 'An outcome',
  status: 'live',
  stack: ['Node.js'],
  links: { github: 'https://github.com/example/repo' },
  tracks: ['backend'],
};

describe('diagramSchema', () => {
  it('accepts edges that point at existing nodes', () => {
    const result = diagramSchema.safeParse({
      nodes: [
        { id: 'client', label: 'Client', x: 0, y: 0 },
        { id: 'api', label: 'API', x: 200, y: 0 },
      ],
      edges: [{ from: 'client', to: 'api' }],
    });
    expect(result.success).toBe(true);
  });

  it('rejects edges to unknown nodes and duplicate node ids', () => {
    const unknown = diagramSchema.safeParse({
      nodes: [{ id: 'api', label: 'API', x: 0, y: 0 }],
      edges: [{ from: 'client', to: 'api' }],
    });
    expect(unknown.success).toBe(false);

    const duplicate = diagramSchema.safeParse({
      nodes: [
        { id: 'api', label: 'API', x: 0, y: 0 },
        { id: 'api', label: 'API 2', x: 1, y: 1 },
      ],
      edges: [],
    });
    expect(duplicate.success).toBe(false);
  });
});

describe('projectSchema', () => {
  it('accepts a valid project without a diagram', () => {
    expect(projectSchema.safeParse(validProject).success).toBe(true);
  });

  it('rejects unknown keys (typo protection) and bad slugs', () => {
    expect(projectSchema.safeParse({ ...validProject, sumary: 'typo' }).success).toBe(false);
    expect(projectSchema.safeParse({ ...validProject, slug: 'Not A Slug' }).success).toBe(false);
  });

  it('rejects non-http(s) links such as javascript:', () => {
    const result = projectSchema.safeParse({
      ...validProject,
      links: { github: 'javascript:alert(1)' },
    });
    expect(result.success).toBe(false);
  });

  it('requires at least one valid track', () => {
    const { tracks: _omit, ...withoutTracks } = validProject;
    expect(projectSchema.safeParse(withoutTracks).success).toBe(false);
    expect(projectSchema.safeParse({ ...validProject, tracks: [] }).success).toBe(false);
    expect(projectSchema.safeParse({ ...validProject, tracks: ['ml'] }).success).toBe(false);
    expect(projectSchema.safeParse({ ...validProject, tracks: ['backend', 'data'] }).success).toBe(
      true,
    );
  });

  it('accepts featured / featuredOrder per track and rejects bad ones', () => {
    const ok = projectSchema.safeParse({
      ...validProject,
      featured: true,
      featuredOrder: { backend: 1, data: 3 },
    });
    expect(ok.success).toBe(true);

    expect(
      projectSchema.safeParse({ ...validProject, featuredOrder: { backend: 0 } }).success,
    ).toBe(false);
    expect(projectSchema.safeParse({ ...validProject, featuredOrder: { ml: 1 } }).success).toBe(
      false,
    );
  });
});

describe('experienceEntrySchema', () => {
  const entry = {
    id: 'acme',
    role: 'Engineer',
    org: 'Acme',
    start: '2025-03',
    end: null,
    bullets: ['Did things'],
  };

  it('accepts YYYY and YYYY-MM, with a null end for the current role', () => {
    expect(experienceEntrySchema.safeParse(entry).success).toBe(true);
  });

  it('rejects malformed dates', () => {
    expect(experienceEntrySchema.safeParse({ ...entry, start: '03/2025' }).success).toBe(false);
  });

  it('tracks are optional, but if present must be valid and non-empty', () => {
    expect(experienceEntrySchema.safeParse({ ...entry, tracks: ['data'] }).success).toBe(true);
    expect(experienceEntrySchema.safeParse({ ...entry, tracks: [] }).success).toBe(false);
    expect(experienceEntrySchema.safeParse({ ...entry, tracks: ['ml'] }).success).toBe(false);
  });
});

describe('trackQuerySchema', () => {
  it('allows no track, backend or data; rejects anything else', () => {
    expect(trackQuerySchema.parse({}).track).toBeUndefined();
    expect(trackQuerySchema.parse({ track: 'backend' }).track).toBe('backend');
    expect(trackQuerySchema.parse({ track: 'data' }).track).toBe('data');
    expect(trackQuerySchema.safeParse({ track: 'ml' }).success).toBe(false);
  });
});

describe('manualPostSchema', () => {
  it('accepts LinkedIn, X and Reddit links with an ISO date', () => {
    for (const [source, url] of [
      ['linkedin', 'https://www.linkedin.com/posts/x'],
      ['x', 'https://x.com/me/status/1'],
      ['reddit', 'https://www.reddit.com/r/learnpython/comments/abc/'],
    ] as const) {
      const ok = manualPostSchema.safeParse({
        title: 'Hello',
        url,
        source,
        publishedAt: '2026-01-15',
      });
      expect(ok.success).toBe(true);
    }

    // Medium is read from its RSS feed, never listed by hand.
    const medium = manualPostSchema.safeParse({
      title: 'Hello',
      url: 'https://medium.com/x',
      source: 'medium',
      publishedAt: '2026-01-15',
    });
    expect(medium.success).toBe(false);

    const badDate = manualPostSchema.safeParse({
      title: 'Hello',
      url: 'https://www.linkedin.com/posts/x',
      source: 'linkedin',
      publishedAt: '15 Jan 2026',
    });
    expect(badDate.success).toBe(false);
  });
});

describe('profileSchema welcome lines', () => {
  const base = {
    name: 'A B',
    preferredName: 'A',
    headline: 'Engineer',
    tagline: 'Tagline',
    taglines: { backend: 'b', dataScience: 'd' },
    shortBio: 'Short',
    bio: ['One'],
    location: 'Lagos',
    email: 'a@example.com',
    resumes: {
      backend: { label: 'B', url: '/resumes/b.pdf' },
      dataScience: { label: 'D', url: '/resumes/d.pdf' },
    },
    links: { github: 'https://github.com/a', linkedin: 'https://linkedin.com/in/a' },
    tags: [],
    techChips: [],
    education: { school: 'S', degree: 'D', period: 'P' },
  };

  it('is optional: a profile without welcome lines is valid', () => {
    expect(profileSchema.safeParse(base).success).toBe(true);
    expect(profileSchema.safeParse({ ...base, welcome: {} }).success).toBe(true);
  });

  it('accepts a role and a tagline, each on its own', () => {
    expect(profileSchema.safeParse({ ...base, welcome: { role: 'Engineer' } }).success).toBe(true);
    expect(profileSchema.safeParse({ ...base, welcome: { tagline: 'Hi.' } }).success).toBe(true);
  });

  it('rejects empty lines and unknown keys (a typo should fail loudly)', () => {
    expect(profileSchema.safeParse({ ...base, welcome: { role: '' } }).success).toBe(false);
    expect(profileSchema.safeParse({ ...base, welcome: { taglne: 'x' } }).success).toBe(false);
  });

  it('defaults interests and socials to empty lists', () => {
    expect(profileSchema.parse(base)).toMatchObject({ interests: [], socials: [] });
  });

  it('accepts interests and icon links, and rejects unknown icons or non-http links', () => {
    const social = { label: 'GitHub', url: 'https://github.com/a', icon: 'github' };
    const ok = profileSchema.safeParse({ ...base, interests: ['Chess'], socials: [social] });
    expect(ok.success).toBe(true);

    for (const bad of [
      { ...social, icon: 'myspace' },
      { ...social, url: 'javascript:alert(1)' },
      { ...social, label: '' },
    ]) {
      expect(profileSchema.safeParse({ ...base, socials: [bad] }).success).toBe(false);
    }
  });
});

describe('changelogSchema', () => {
  const release = { version: '2.0.0', date: '2026-07-01', added: ['A new role'] };

  it('fills the headings that were left out with empty lists', () => {
    expect(changelogReleaseSchema.parse(release)).toEqual({
      ...release,
      changed: [],
      deprecated: [],
      removed: [],
      fixed: [],
    });
  });

  it('accepts a date as coarse as its source, and rejects anything else', () => {
    for (const date of ['2026', '2026-07', '2026-07-01']) {
      expect(changelogReleaseSchema.safeParse({ ...release, date }).success).toBe(true);
    }
    for (const date of ['July 2026', '2026-13', '2026-02-30', 'TODO']) {
      expect(changelogReleaseSchema.safeParse({ ...release, date }).success).toBe(false);
    }
  });

  it('requires MAJOR.MINOR.PATCH versions that are unique', () => {
    for (const version of ['2', '2.0', 'v2.0.0', '02.0.0']) {
      expect(changelogReleaseSchema.safeParse({ ...release, version }).success).toBe(false);
    }
    expect(changelogSchema.safeParse([release, { ...release, version: '2.1.0' }]).success).toBe(
      true,
    );
    expect(changelogSchema.safeParse([release, release]).success).toBe(false);
  });

  it('allows one undated "Unreleased" entry, and no other release without a date', () => {
    const unreleased = { version: 'Unreleased', added: ['A plan'] };
    expect(changelogSchema.safeParse([unreleased, release]).success).toBe(true);
    expect(changelogReleaseSchema.safeParse({ ...unreleased, date: '2026' }).success).toBe(false);
    expect(changelogReleaseSchema.safeParse({ version: '2.0.0' }).success).toBe(false);
    expect(changelogReleaseSchema.safeParse({ version: 'unreleased' }).success).toBe(false);
    expect(changelogSchema.safeParse([unreleased, unreleased]).success).toBe(false);
  });

  it('takes the usual optional tracks and rejects unknown headings', () => {
    expect(changelogReleaseSchema.safeParse({ ...release, tracks: ['data'] }).success).toBe(true);
    expect(changelogReleaseSchema.safeParse({ ...release, tracks: [] }).success).toBe(false);
    expect(changelogReleaseSchema.safeParse({ ...release, improved: ['x'] }).success).toBe(false);
  });
});

describe('followAlongsSchema', () => {
  const entry = {
    slug: 'example',
    title: 'Example',
    description: 'What it covers',
    tags: ['Node.js'],
    original: { author: 'Someone', url: 'https://github.com/someone/example' },
    repo: 'https://github.com/me/example',
  };

  it('accepts an entry, with or without tracks, and an empty list', () => {
    expect(followAlongSchema.safeParse(entry).success).toBe(true);
    expect(followAlongSchema.safeParse({ ...entry, tracks: ['backend'] }).success).toBe(true);
    expect(followAlongsSchema.safeParse([]).success).toBe(true);
  });

  it('requires credit to the original creator and safe links', () => {
    const { original: _omit, ...uncredited } = entry;
    expect(followAlongSchema.safeParse(uncredited).success).toBe(false);
    expect(followAlongSchema.safeParse({ ...entry, repo: 'javascript:alert(1)' }).success).toBe(
      false,
    );
  });

  it('requires unique slugs', () => {
    expect(followAlongsSchema.safeParse([entry, entry]).success).toBe(false);
  });
});

describe('relatedProject on posts', () => {
  const post = {
    title: 'Hello',
    url: 'https://www.linkedin.com/posts/x',
    source: 'linkedin',
    publishedAt: '2026-01-15',
  };
  const content = {
    profile: {
      name: 'A B',
      preferredName: 'A',
      headline: 'Engineer',
      tagline: 'Tagline',
      taglines: { backend: 'b', dataScience: 'd' },
      shortBio: 'Short',
      bio: ['One'],
      location: 'Lagos',
      email: 'a@example.com',
      resumes: {
        backend: { label: 'B', url: '/resumes/b.pdf' },
        dataScience: { label: 'D', url: '/resumes/d.pdf' },
      },
      links: { github: 'https://github.com/a', linkedin: 'https://linkedin.com/in/a' },
      tags: [],
      techChips: [],
      education: { school: 'S', degree: 'D', period: 'P' },
    },
    projects: [validProject],
    experience: [],
    skills: [],
    achievements: [],
    certifications: [],
    posts: [],
    changelog: [],
    followalongs: [],
  };

  it('a post takes the usual optional tracks', () => {
    expect(manualPostSchema.safeParse({ ...post, tracks: ['data'] }).success).toBe(true);
    expect(manualPostSchema.safeParse({ ...post, tracks: [] }).success).toBe(false);
    expect(manualPostSchema.safeParse({ ...post, tracks: ['ml'] }).success).toBe(false);
  });

  it('is optional and must name a project that exists', () => {
    const withPost = (extra: object) =>
      contentSchema.safeParse({ ...content, posts: [{ ...post, ...extra }] });

    expect(withPost({}).success).toBe(true);
    expect(withPost({ relatedProject: 'example-project' }).success).toBe(true);

    const unknown = withPost({ relatedProject: 'no-such-project' });
    expect(unknown.success).toBe(false);
    expect(unknown.error?.issues[0]?.path).toEqual(['posts', 0, 'relatedProject']);
  });
});
