import { describe, expect, it, vi } from 'vitest';
import {
  buildReadmeDocument,
  createGithubClient,
  GithubError,
  languageShares,
  parseGithubRepo,
  parseRepoInfo,
} from './github';

describe('parseGithubRepo', () => {
  it('reads owner and repo from a repo link, however deep', () => {
    const expected = { owner: 'SODUSOLA', repo: 'AEGIS' };
    expect(parseGithubRepo('https://github.com/SODUSOLA/AEGIS')).toEqual(expected);
    expect(parseGithubRepo('https://www.github.com/SODUSOLA/AEGIS/')).toEqual(expected);
    expect(parseGithubRepo('https://github.com/SODUSOLA/AEGIS/tree/main/src')).toEqual(expected);
    expect(parseGithubRepo('https://github.com/SODUSOLA/AEGIS.git')).toEqual(expected);
  });

  it('is not fooled by profiles, site pages or other hosts', () => {
    for (const other of [
      'https://github.com/SODUSOLA',
      'https://github.com/',
      'https://github.com/settings/profile',
      'https://github.com/orgs/acme/people',
      'https://notgithub.com/a/b',
      'https://github.com.evil.example/a/b',
      'https://gist.github.com/a/b',
      'not a url',
    ]) {
      expect(parseGithubRepo(other), other).toBeNull();
    }
  });
});

describe('parseRepoInfo', () => {
  const ref = { owner: 'a', repo: 'b' };

  it('keeps the fields we show and copes with missing ones', () => {
    const info = parseRepoInfo({ full_name: 'a/b', stargazers_count: 5, topics: ['x', 3] }, ref);
    expect(info).toMatchObject({
      fullName: 'a/b',
      stars: 5,
      forks: 0,
      description: null,
      topics: ['x'],
      defaultBranch: 'main',
      htmlUrl: 'https://github.com/a/b',
    });
    expect(parseRepoInfo(null, ref).fullName).toBe('a/b');
  });

  it('only links to http(s) homepages and hides an unknown licence', () => {
    expect(parseRepoInfo({ homepage: 'javascript:alert(1)' }, ref).homepage).toBeNull();
    expect(parseRepoInfo({ homepage: 'https://x.dev' }, ref).homepage).toBe('https://x.dev');
    expect(parseRepoInfo({ license: { spdx_id: 'NOASSERTION', name: 'Other' } }, ref).license).toBe(
      'Other',
    );
    expect(parseRepoInfo({ license: { spdx_id: 'MIT' } }, ref).license).toBe('MIT');
  });
});

describe('languageShares', () => {
  it('turns bytes into percentages, biggest first, grouping the tail as Other', () => {
    const shares = languageShares({ A: 500, B: 300, C: 100, D: 50, E: 30, F: 15, G: 5 }, 3);
    expect(shares).toEqual([
      { name: 'A', percent: 50 },
      { name: 'B', percent: 30 },
      { name: 'C', percent: 10 },
      { name: 'Other', percent: 10 },
    ]);
  });
  it('is empty for nothing usable', () => {
    expect(languageShares({})).toEqual([]);
    expect(languageShares(null)).toEqual([]);
    expect(languageShares({ A: 0 })).toEqual([]);
  });
});

describe('createGithubClient', () => {
  const ref = { owner: 'a', repo: 'b' };
  const respond = (routes: Record<string, Response>) =>
    vi.fn(async (url: string) => {
      const key = Object.keys(routes).find((path) => url.endsWith(path));
      return key ? routes[key]!.clone() : new Response('', { status: 404 });
    });

  it('loads the repo, languages and README, and remembers it for the visit', async () => {
    const fetchImpl = respond({
      '/repos/a/b': new Response(JSON.stringify({ full_name: 'a/b' })),
      '/languages': new Response(JSON.stringify({ TS: 10 })),
      '/readme': new Response('<p>hi</p>'),
    });
    const client = createGithubClient(fetchImpl);
    const preview = await client.load(ref);
    expect(preview.info.fullName).toBe('a/b');
    expect(preview.languages).toEqual([{ name: 'TS', percent: 100 }]);
    expect(preview.readmeHtml).toBe('<p>hi</p>');
    await client.load({ owner: 'A', repo: 'B' }); // same repo, different case
    expect(fetchImpl).toHaveBeenCalledTimes(3);
  });

  it('treats a missing README as normal', async () => {
    const client = createGithubClient(
      respond({ '/repos/a/b': new Response('{}'), '/languages': new Response('{}') }),
    );
    expect((await client.load(ref)).readmeHtml).toBeNull();
  });

  it('reports not-found, rate limits and network failures as distinct errors', async () => {
    const kind = async (fetchImpl: Parameters<typeof createGithubClient>[0]) =>
      createGithubClient(fetchImpl)
        .load(ref)
        .catch((error: unknown) => (error instanceof GithubError ? error.kind : 'other'));
    expect(await kind(respond({}))).toBe('not-found');
    expect(await kind(async () => new Response('', { status: 403 }))).toBe('rate-limit');
    expect(await kind(async () => new Response('', { status: 429 }))).toBe('rate-limit');
    expect(await kind(async () => Promise.reject(new TypeError('offline')))).toBe('network');
  });

  it('does not remember a failure, so a retry asks again', async () => {
    const fetchImpl = vi
      .fn<(url: string) => Promise<Response>>()
      .mockRejectedValue(new TypeError('offline'));
    const client = createGithubClient(fetchImpl);
    await client.load(ref).catch(() => undefined);
    await client.load(ref).catch(() => undefined);
    expect(fetchImpl).toHaveBeenCalledTimes(6); // 3 calls per attempt
  });
});

describe('buildReadmeDocument', () => {
  const doc = buildReadmeDocument(
    '<h1><a href="#top">Top</a></h1><img src="docs/a.png"><a href="https://x.dev">x</a>',
    { owner: 'o', repo: 'r' },
    'main',
  );

  it('resolves relative images against the raw files and opens links in a new tab', () => {
    expect(doc).toContain(
      '<base href="https://raw.githubusercontent.com/o/r/main/" target="_blank">',
    );
  });
  it('switches off same-page anchors, which would open the raw file', () => {
    expect(doc).not.toContain('href="#top"');
    expect(doc).toContain('data-anchor="#top"');
  });
  it('carries a policy that allows no scripts, frames or network except images', () => {
    expect(doc).toContain("default-src 'none'; img-src https: data:; style-src 'unsafe-inline'");
  });
  it('cannot be broken out of the <base> tag by an odd branch name', () => {
    const odd = buildReadmeDocument('', { owner: 'o', repo: 'r' }, 'x"><script>alert(1)</script>');
    expect(odd).not.toContain('<script>');
  });
});
