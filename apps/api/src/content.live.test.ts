import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { App } from './app.js';
import { loadContent } from './repositories/content.repository.js';
import { buildTestApp } from './test-utils.js';

/**
 * Checks on the REAL content files (what Daniel approved), as opposed to content.test.ts which
 * tests the filtering logic against fixtures. If you change the approved lists on purpose,
 * update the expectations here.
 */

/**
 * Some work may only be described in general terms. The words that would give it away are
 * confidential themselves, so they are not written here: they live in a file that is never
 * uploaded (see `.gitignore`), one regular expression per line, `#` starting a comment. On a
 * copy of the code without that file the check is skipped, and the test report shows it.
 */
const WORD_LIST = new URL('../confidential-words.local.txt', import.meta.url);

function confidentialWords(): RegExp | undefined {
  if (!existsSync(WORD_LIST)) return undefined;
  const patterns = readFileSync(WORD_LIST, 'utf8')
    .split('\n')
    .map((line) => line.trim())
    .filter((line) => line !== '' && !line.startsWith('#'));
  // A list that is there but empty would pass everything: that is a mistake, not a skip.
  if (patterns.length === 0) throw new Error('confidential-words.local.txt lists no words');
  return new RegExp(patterns.join('|'), 'i');
}

describe('confidential wording', () => {
  const contentDir = new URL('./content/', import.meta.url);
  const files = readdirSync(contentDir).filter((name) => name.endsWith('.json'));
  const words = confidentialWords();

  it('finds the content files', () => {
    expect(files.length).toBeGreaterThanOrEqual(9);
  });

  it.skipIf(!words).each(files)('%s contains none of the listed words', (name) => {
    const text = readFileSync(new URL(name, contentDir), 'utf8');
    expect(text).not.toMatch(words!);
  });
});

describe('approved changelog', () => {
  const { changelog, followalongs, profile } = loadContent();

  it('has the 23 entries of Daniel’s own changelog, newest version first', () => {
    expect(changelog.map((release) => release.version)).toEqual([
      'Unreleased',
      '6.1.0',
      '6.0.0',
      '5.2.0',
      '5.1.0',
      '5.0.0',
      '4.4.1',
      '4.4.0',
      '4.3.0',
      '4.2.2',
      '4.2.1',
      '4.2.0',
      '4.1.0',
      '4.0.0',
      '3.2.0',
      '3.1.0',
      '3.0.1',
      '3.0.0',
      '2.0.0',
      '1.1.0',
      '1.0.1',
      '1.0.0',
      '0.1.0',
    ]);
  });

  it('leaves exactly the approved releases untagged, so they show on every track', () => {
    expect(
      changelog.filter((release) => !release.tracks).map((release) => release.version),
    ).toEqual(['Unreleased', '5.2.0', '4.2.2', '3.2.0', '1.1.0', '1.0.0', '0.1.0']);
  });

  it('has no follow-alongs or interests until Daniel supplies them', () => {
    expect(followalongs).toEqual([]);
    expect(profile.interests).toEqual([]);
  });

  it('icon links point at the same profiles as `links`', () => {
    expect(profile.socials.map((social) => [social.icon, social.url])).toEqual([
      ['github', profile.links.github],
      ['linkedin', profile.links.linkedin],
    ]);
  });
});

describe('approved live content', () => {
  let app: App;

  beforeAll(async () => {
    ({ app } = await buildTestApp());
    await app.ready();
  });
  afterAll(async () => {
    await app.close();
  });

  const getJson = async <T>(url: string) => (await app.inject({ method: 'GET', url })).json<T>();
  const slugs = async (url: string) => (await getJson<{ slug: string }[]>(url)).map((p) => p.slug);

  it('serves the changelog split by track, and an empty follow-along list', async () => {
    const releases = async (query: string) =>
      (await getJson<{ version: string }[]>(`/v1/changelog${query}`)).map((r) => r.version);
    const all = await releases('');
    expect(all).toHaveLength(23);
    // The file is written newest first, so serving it sorted must not reorder it.
    expect(all).toEqual(loadContent().changelog.map((r) => r.version));
    expect(await releases('?track=backend')).toHaveLength(18);
    expect(await releases('?track=data')).toHaveLength(12);
    expect(await getJson('/v1/followalongs')).toEqual([]);
  });

  it('?track=backend returns the 5 approved backend projects, featured first', async () => {
    expect(await slugs('/v1/projects?track=backend')).toEqual([
      'healthcare-platform',
      'aegis',
      'assettrack',
      'halocity',
      'renewly',
    ]);
  });

  it('?track=data returns the 4 approved data projects, featured first', async () => {
    expect(await slugs('/v1/projects?track=data')).toEqual([
      'insightflow',
      'expenseparser',
      'housing-price-lekki',
      'ai-job-market-eda',
    ]);
  });

  it('no track returns all 9 projects', async () => {
    expect(await slugs('/v1/projects')).toHaveLength(9);
  });

  it('The healthcare platform is described generically and has no links or diagram', async () => {
    const projects =
      await getJson<{ slug: string; summary: string; links: object; diagram?: unknown }[]>(
        '/v1/projects',
      );
    const platform = projects.find((p) => p.slug === 'healthcare-platform');
    expect(platform?.summary).toBe('A digital healthcare platform');
    expect(platform?.links).toEqual({});
    expect(platform?.diagram).toBeUndefined();
  });

  it('projects carry a start date where one is known', async () => {
    const projects = await getJson<{ slug: string; startedAt?: string }[]>('/v1/projects');
    const dated = Object.fromEntries(projects.map((p) => [p.slug, p.startedAt]));
    expect(dated).toMatchObject({
      aegis: '2026-06',
      halocity: '2026-06',
      insightflow: '2025-08',
      expenseparser: '2025-09',
      'ai-job-market-eda': '2026-02',
    });
    // No GitHub repo is known for this one, so no date is invented.
    expect(dated['housing-price-lekki']).toBeUndefined();
  });

  it('certifications split by track as approved', async () => {
    const ids = async (track: string) =>
      (await getJson<{ id: string }[]>(`/v1/certifications?track=${track}`)).map((c) => c.id);
    // The Nestlé course is untagged on purpose (track-tagging is Daniel's call), so it shows on both.
    expect(await ids('data')).toEqual([
      'nestle-resilience-elearning',
      'gcp-ml-apis-skill-badge',
      'new-horizons-python',
    ]);
    expect(await ids('backend')).toEqual([
      'certified-nomba-developer',
      'nestle-resilience-elearning',
      'techiversity-backend-engineering',
      'techcrush-backend-engineering',
    ]);
  });

  it('experience: each CV-specific role shows only on its track; shared roles show on both', async () => {
    const ids = async (track: string) =>
      (await getJson<{ id: string }[]>(`/v1/experience?track=${track}`)).map((e) => e.id);
    const backend = await ids('backend');
    const data = await ids('data');
    expect(backend).toContain('healthcare-platform');
    expect(backend).not.toContain('flexisaf-ml');
    expect(data).toContain('flexisaf-ml');
    expect(data).not.toContain('healthcare-platform');
    expect(backend).toContain('freelance-automation'); // untagged => both
    expect(data).toContain('freelance-automation');
  });
});
