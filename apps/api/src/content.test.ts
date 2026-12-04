import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import {
  achievementSchema,
  certificationSchema,
  changelogReleaseSchema,
  errorResponseSchema,
  experienceEntrySchema,
  followAlongSchema,
  profileSchema,
  projectSchema,
  skillCategorySchema,
  type ChangelogRelease,
  type Content,
  type ExperienceEntry,
  type FollowAlong,
  type Project,
  type SkillCategory,
} from '@portfolio/shared';
import { z } from 'zod';
import type { App } from './app.js';
import { buildTestApp } from './test-utils.js';
import { loadContent } from './repositories/content.repository.js';

// ---------- fixtures: small, schema-valid data with tracks, so filtering can be tested ----------

function project(slug: string, extra: Partial<Project>): Project {
  return {
    slug,
    title: slug,
    summary: 'summary',
    problem: 'problem',
    outcome: 'outcome',
    status: 'live',
    stack: ['Node.js'],
    links: {},
    tracks: ['backend'],
    ...extra,
  };
}

const experience = (id: string, tracks?: ExperienceEntry['tracks']): ExperienceEntry => ({
  id,
  role: 'Role',
  org: 'Org',
  start: '2025',
  end: null,
  bullets: ['did things'],
  ...(tracks ? { tracks } : {}),
});

const skill = (category: string, tracks?: SkillCategory['tracks']): SkillCategory => ({
  category,
  skills: ['x'],
  ...(tracks ? { tracks } : {}),
});

const release = (version: string, tracks?: ChangelogRelease['tracks']): ChangelogRelease => ({
  version,
  date: '2025',
  added: ['did things'],
  changed: [],
  deprecated: [],
  removed: [],
  fixed: [],
  ...(tracks ? { tracks } : {}),
});

const followAlong = (slug: string, tracks?: FollowAlong['tracks']): FollowAlong => ({
  slug,
  title: slug,
  description: 'description',
  tags: ['Node.js'],
  original: { author: 'Someone', url: 'https://github.com/someone/tutorial' },
  repo: 'https://github.com/me/tutorial',
  ...(tracks ? { tracks } : {}),
});

function fixtureContent(): Content {
  return {
    ...loadContent(),
    // file order: p1..p6
    projects: [
      project('p1', { tracks: ['backend'], featured: true, featuredOrder: { backend: 2 } }),
      project('p2', { tracks: ['data'], featured: true, featuredOrder: { data: 1 } }),
      project('p3', {
        tracks: ['backend', 'data'],
        featured: true,
        featuredOrder: { backend: 1, data: 3 },
      }),
      project('p4', { tracks: ['backend'] }),
      project('p5', { tracks: ['data'] }),
      // featured but with no order for "backend": must come after the ordered featured ones
      project('p6', { tracks: ['backend'], featured: true }),
    ],
    experience: [
      experience('untagged'),
      experience('data-only', ['data']),
      experience('backend-only', ['backend']),
    ],
    skills: [skill('Untagged'), skill('Data', ['data']), skill('Backend', ['backend'])],
    // deliberately out of order, with a two-digit part that would sort wrongly as text
    changelog: [
      release('4.9.0', ['backend']),
      release('10.0.0'),
      release('4.10.0', ['data']),
      release('4.9.2', ['backend']),
      { ...release('Unreleased', ['data']), date: undefined },
    ],
    followalongs: [
      followAlong('untagged'),
      followAlong('data-only', ['data']),
      followAlong('backend-only', ['backend']),
    ],
  };
}

// ---------- repository ----------

describe('content repository', () => {
  it('the real JSON files in src/content pass validation', () => {
    // Guards against a typo in a JSON file ever reaching production.
    expect(() => loadContent()).not.toThrow();
  });

  it('names the file and field when content is invalid', () => {
    const good = loadContent();
    const broken = {
      ...good,
      profile: { ...good.profile, links: { ...good.profile.links, github: 'javascript:alert(1)' } },
    };
    expect(() => loadContent(broken)).toThrow(/content\/profile\.json -> links\.github/);
  });

  it('requires `tracks` on every project and rejects unknown tracks', () => {
    const good = loadContent();
    const { tracks: _omit, ...noTracks } = project('x', {});
    expect(() => loadContent({ ...good, projects: [noTracks] })).toThrow(
      /content\/projects\.json -> 0\.tracks/,
    );
    expect(() =>
      loadContent({ ...good, projects: [{ ...project('x', {}), tracks: ['ml'] }] }),
    ).toThrow(/content\/projects\.json -> 0\.tracks/);
  });

  it('rejects duplicate project slugs', () => {
    const good = loadContent();
    expect(() => loadContent({ ...good, projects: [project('a', {}), project('a', {})] })).toThrow(
      /unique/,
    );
  });

  it('names the changelog and follow-along files when they are wrong', () => {
    const good = loadContent();
    const release = { version: '1.0.0', date: '2025', added: ['x'] };
    expect(() => loadContent({ ...good, changelog: [release, release] })).toThrow(
      /content\/changelog\.json.*unique/,
    );
    expect(() => loadContent({ ...good, followalongs: [{ slug: 'x' }] })).toThrow(
      /content\/followalongs\.json -> 0\.title/,
    );
  });

  it('rejects content with a missing file/key', () => {
    const withoutProfile: Record<string, unknown> = { ...loadContent() };
    delete withoutProfile.profile;
    expect(() => loadContent(withoutProfile)).toThrow(/content\/profile\.json/);
  });
});

// ---------- routes: real content ----------

describe('GET /v1 content endpoints (real content)', () => {
  let app: App;

  beforeAll(async () => {
    ({ app } = await buildTestApp());
    await app.ready();
  });
  afterAll(async () => {
    await app.close();
  });

  const cases = [
    ['/v1/projects', z.array(projectSchema)],
    ['/v1/experience', z.array(experienceEntrySchema)],
    ['/v1/skills', z.array(skillCategorySchema)],
    ['/v1/achievements', z.array(achievementSchema)],
    ['/v1/certifications', z.array(certificationSchema)],
    ['/v1/changelog', z.array(changelogReleaseSchema)],
    ['/v1/followalongs', z.array(followAlongSchema)],
  ] as const;

  it.each(cases)('%s returns 200 with data matching the shared schema', async (url, schema) => {
    const res = await app.inject({ method: 'GET', url });
    expect(res.statusCode).toBe(200);
    expect(schema.safeParse(res.json()).success).toBe(true);
  });

  it('GET /v1/profile returns both resumes and both taglines', async () => {
    const res = await app.inject({ method: 'GET', url: '/v1/profile' });
    expect(res.statusCode).toBe(200);
    const profile = profileSchema.parse(res.json());
    expect(profile.resumes.backend.url).toBe('/resumes/daniel-odusola-backend.pdf');
    expect(profile.resumes.dataScience.url).toBe('/resumes/daniel-odusola-data-science.pdf');
    expect(profile.taglines.backend).toBeTruthy();
    expect(profile.taglines.dataScience).toBeTruthy();
  });

  it('GET /v1/profile returns interests and socials, even when interests is empty', async () => {
    const res = await app.inject({ method: 'GET', url: '/v1/profile' });
    const body = res.json<{ interests: unknown; socials: unknown[] }>();
    expect(body.interests).toEqual([]);
    expect(body.socials.length).toBeGreaterThan(0);
  });

  it('untagged items appear under every track (achievements are untagged for now)', async () => {
    const all = (await app.inject({ method: 'GET', url: '/v1/achievements' })).json<unknown[]>();
    expect(all.length).toBeGreaterThan(0);
    for (const track of ['backend', 'data']) {
      const res = await app.inject({ method: 'GET', url: `/v1/achievements?track=${track}` });
      expect(res.json<unknown[]>()).toHaveLength(all.length);
    }
  });

  it('sets a short public cache header on successful content responses only', async () => {
    const ok = await app.inject({ method: 'GET', url: '/v1/profile' });
    expect(ok.headers['cache-control']).toBe('public, max-age=300');

    const bad = await app.inject({ method: 'GET', url: '/v1/projects?track=ml' });
    expect(bad.statusCode).toBe(400);
    expect(bad.headers['cache-control']).toBeUndefined();
  });
});

// ---------- routes: ?track= filtering and ordering (fixture data) ----------

describe('?track= filtering and ordering', () => {
  let app: App;

  beforeAll(async () => {
    ({ app } = await buildTestApp({ content: fixtureContent() }));
    await app.ready();
  });
  afterAll(async () => {
    await app.close();
  });

  const slugs = async (url: string) =>
    (await app.inject({ method: 'GET', url })).json<{ slug: string }[]>().map((p) => p.slug);

  it('no param returns everything in file order (no featured sorting)', async () => {
    expect(await slugs('/v1/projects')).toEqual(['p1', 'p2', 'p3', 'p4', 'p5', 'p6']);
  });

  it('?track=backend keeps backend projects, featured first by featuredOrder.backend', async () => {
    // featured: p3 (1), p1 (2), p6 (no order => last among featured); then the rest in file order
    expect(await slugs('/v1/projects?track=backend')).toEqual(['p3', 'p1', 'p6', 'p4']);
  });

  it('?track=data keeps data projects, featured first by featuredOrder.data', async () => {
    // featured: p2 (1), p3 (3); then p5
    expect(await slugs('/v1/projects?track=data')).toEqual(['p2', 'p3', 'p5']);
  });

  it('experience and skills: tagged items filter, untagged items always stay', async () => {
    const exp = async (track: string) =>
      (await app.inject({ method: 'GET', url: `/v1/experience?track=${track}` }))
        .json<{ id: string }[]>()
        .map((e) => e.id);
    expect(await exp('backend')).toEqual(['untagged', 'backend-only']);
    expect(await exp('data')).toEqual(['untagged', 'data-only']);

    const cats = async (track: string) =>
      (await app.inject({ method: 'GET', url: `/v1/skills?track=${track}` }))
        .json<{ category: string }[]>()
        .map((s) => s.category);
    expect(await cats('backend')).toEqual(['Untagged', 'Backend']);
    expect(await cats('data')).toEqual(['Untagged', 'Data']);
  });

  it('changelog: newest version first, comparing each part as a number', async () => {
    const versions = async (query: string) =>
      (await app.inject({ method: 'GET', url: `/v1/changelog${query}` }))
        .json<{ version: string }[]>()
        .map((r) => r.version);
    expect(await versions('')).toEqual(['Unreleased', '10.0.0', '4.10.0', '4.9.2', '4.9.0']);
    expect(await versions('?track=backend')).toEqual(['10.0.0', '4.9.2', '4.9.0']);
    expect(await versions('?track=data')).toEqual(['Unreleased', '10.0.0', '4.10.0']);
  });

  it('follow-alongs: filtered by track, otherwise in file order', async () => {
    expect(await slugs('/v1/followalongs')).toEqual(['untagged', 'data-only', 'backend-only']);
    expect(await slugs('/v1/followalongs?track=backend')).toEqual(['untagged', 'backend-only']);
    expect(await slugs('/v1/followalongs?track=data')).toEqual(['untagged', 'data-only']);
  });

  it('an invalid track is a 400 in the consistent error shape', async () => {
    for (const url of [
      '/v1/projects',
      '/v1/skills',
      '/v1/experience',
      '/v1/changelog',
      '/v1/followalongs',
    ]) {
      const res = await app.inject({ method: 'GET', url: `${url}?track=ml` });
      expect(res.statusCode).toBe(400);
      expect(errorResponseSchema.parse(res.json()).error.code).toBe('VALIDATION_ERROR');
    }
  });
});
