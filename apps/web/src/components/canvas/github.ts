/**
 * Everything the mini browser needs to show a GitHub repository without embedding github.com
 * (which forbids it): recognising a repo link, asking GitHub's public API for the details, and
 * turning the README into a safe document.
 *
 * No key is used. GitHub allows 60 anonymous API calls an hour per visitor (each repo costs 3),
 * so results are remembered for the visit and a rate limit is reported as its own error.
 * No React or DOM here, so all of it is easy to test.
 */

const API = 'https://api.github.com';

/** Top-level github.com paths that are pages, not account names. */
const RESERVED_OWNERS = new Set([
  'about',
  'apps',
  'collections',
  'contact',
  'events',
  'explore',
  'features',
  'issues',
  'login',
  'marketplace',
  'new',
  'notifications',
  'orgs',
  'pricing',
  'pulls',
  'search',
  'security',
  'settings',
  'sponsors',
  'topics',
  'trending',
]);

export interface RepoRef {
  owner: string;
  repo: string;
}

/** `https://github.com/owner/repo/...` -> `{ owner, repo }`. Profiles and other pages -> null. */
export function parseGithubRepo(address: string): RepoRef | null {
  let url: URL;
  try {
    url = new URL(address);
  } catch {
    return null;
  }
  if (url.hostname !== 'github.com' && url.hostname !== 'www.github.com') return null;
  const [owner, rawRepo] = url.pathname.split('/').filter(Boolean);
  const repo = rawRepo?.replace(/\.git$/, '');
  const valid = /^[A-Za-z0-9](?:[A-Za-z0-9-]{0,38})$/;
  if (!owner || !repo || RESERVED_OWNERS.has(owner.toLowerCase())) return null;
  if (!valid.test(owner) || !/^[A-Za-z0-9._-]{1,100}$/.test(repo)) return null;
  return { owner, repo };
}

// ---------- the data ----------

export interface RepoInfo {
  fullName: string;
  description: string | null;
  htmlUrl: string;
  stars: number;
  forks: number;
  language: string | null;
  topics: string[];
  /** The project's own website, if the owner set one. */
  homepage: string | null;
  license: string | null;
  defaultBranch: string;
  pushedAt: string | null;
  archived: boolean;
}

export interface LanguageShare {
  name: string;
  percent: number;
}

export interface RepoPreview {
  info: RepoInfo;
  languages: LanguageShare[];
  /** GitHub's own rendering of the README (null when the repo has none). Untrusted: see below. */
  readmeHtml: string | null;
}

export type GithubErrorKind = 'not-found' | 'rate-limit' | 'network';

export class GithubError extends Error {
  constructor(public readonly kind: GithubErrorKind) {
    super(`GitHub: ${kind}`);
  }
}

const text = (value: unknown): string | null =>
  typeof value === 'string' && value.trim() ? value : null;
const count = (value: unknown): number => (typeof value === 'number' ? value : 0);

/** Pick only the fields we use from GitHub's reply, tolerating anything missing. */
export function parseRepoInfo(json: unknown, ref: RepoRef): RepoInfo {
  const data = (typeof json === 'object' && json !== null ? json : {}) as Record<string, unknown>;
  const license = data.license as { spdx_id?: unknown; name?: unknown } | null | undefined;
  const spdx = text(license?.spdx_id);
  const homepage = text(data.homepage);
  return {
    fullName: text(data.full_name) ?? `${ref.owner}/${ref.repo}`,
    description: text(data.description),
    htmlUrl: text(data.html_url) ?? `https://github.com/${ref.owner}/${ref.repo}`,
    stars: count(data.stargazers_count),
    forks: count(data.forks_count),
    language: text(data.language),
    topics: Array.isArray(data.topics)
      ? data.topics.filter((topic): topic is string => typeof topic === 'string')
      : [],
    // Only ever link to a real web address, whatever the owner typed into the field.
    homepage: homepage && /^https?:\/\//i.test(homepage) ? homepage : null,
    license: spdx && spdx !== 'NOASSERTION' ? spdx : text(license?.name),
    defaultBranch: text(data.default_branch) ?? 'main',
    pushedAt: text(data.pushed_at),
    archived: data.archived === true,
  };
}

/** Bytes per language -> the biggest few as percentages, with the rest grouped as "Other". */
export function languageShares(bytes: unknown, max = 5): LanguageShare[] {
  if (typeof bytes !== 'object' || bytes === null) return [];
  const entries = Object.entries(bytes as Record<string, unknown>)
    .filter((entry): entry is [string, number] => typeof entry[1] === 'number' && entry[1] > 0)
    .sort((a, b) => b[1] - a[1]);
  const total = entries.reduce((sum, [, size]) => sum + size, 0);
  if (total === 0) return [];
  const shares = entries.slice(0, max).map(([name, size]) => ({
    name,
    percent: Math.round((size / total) * 100),
  }));
  const restBytes = entries.slice(max).reduce((sum, [, size]) => sum + size, 0);
  if (restBytes > 0) shares.push({ name: 'Other', percent: Math.round((restBytes / total) * 100) });
  return shares.filter((share) => share.percent > 0);
}

// ---------- the client ----------

type FetchLike = (input: string, init?: RequestInit) => Promise<Response>;

/** `fetchImpl` is injectable so tests never touch the network. */
export function createGithubClient(fetchImpl: FetchLike) {
  const remembered = new Map<string, Promise<RepoPreview>>();

  async function get(path: string, accept: string): Promise<Response> {
    let response: Response;
    try {
      response = await fetchImpl(`${API}${path}`, { headers: { Accept: accept } });
    } catch {
      throw new GithubError('network');
    }
    if (response.status === 429) throw new GithubError('rate-limit');
    if (response.status === 403) {
      // GitHub answers 403 when the hourly limit is used up (and for a few blocked repos).
      throw new GithubError('rate-limit');
    }
    return response;
  }

  async function load(ref: RepoRef): Promise<RepoPreview> {
    const base = `/repos/${encodeURIComponent(ref.owner)}/${encodeURIComponent(ref.repo)}`;
    const [repo, languages, readme] = await Promise.all([
      get(base, 'application/vnd.github+json'),
      get(`${base}/languages`, 'application/vnd.github+json'),
      get(`${base}/readme`, 'application/vnd.github.html+json'),
    ]);
    if (repo.status === 404) throw new GithubError('not-found');
    if (!repo.ok) throw new GithubError('network');
    return {
      info: parseRepoInfo(await repo.json(), ref),
      languages: languages.ok ? languageShares(await languages.json()) : [],
      // A missing README is normal, not an error.
      readmeHtml: readme.ok ? await readme.text() : null,
    };
  }

  return {
    /** Same repo twice in a visit costs nothing the second time. Failures are not remembered. */
    load(ref: RepoRef): Promise<RepoPreview> {
      const key = `${ref.owner}/${ref.repo}`.toLowerCase();
      let pending = remembered.get(key);
      if (!pending) {
        pending = load(ref);
        remembered.set(key, pending);
        pending.catch(() => remembered.delete(key));
      }
      return pending;
    },
  };
}

// ---------- the README ----------

const escapeAttribute = (value: string) =>
  value.replace(/&/g, '&amp;').replace(/"/g, '&quot;').replace(/</g, '&lt;');

/**
 * A complete HTML page for the README, to be put in a sandboxed `<iframe srcdoc>`.
 * GitHub's HTML is already sanitised by GitHub, but it is still someone else's markup, so it
 * never touches our own page: the frame has no scripts and no access to this site, and the
 * Content-Security-Policy below only lets it show images and its own inline styles.
 *  - `<base>` resolves relative images against the repo's raw files, and opens links in a new tab.
 *  - Same-page `#anchor` links are switched off (they would open the raw file in a new tab).
 */
export function buildReadmeDocument(html: string, ref: RepoRef, branch: string): string {
  const raw = `https://raw.githubusercontent.com/${[ref.owner, ref.repo, branch]
    .map(encodeURIComponent)
    .join('/')}/`;
  const body = html.replace(/href="#/g, 'data-anchor="#');
  return `<!doctype html>
<html lang="en"><head><meta charset="utf-8">
<meta http-equiv="Content-Security-Policy" content="default-src 'none'; img-src https: data:; style-src 'unsafe-inline'">
<base href="${escapeAttribute(raw)}" target="_blank">
<style>
  body { margin: 0; padding: 20px 24px; background: #fff; color: #1f2328;
    font: 15px/1.6 system-ui, -apple-system, 'Segoe UI', sans-serif; word-wrap: break-word; }
  img { max-width: 100%; height: auto; }
  a { color: #0969da; }
  h1, h2 { border-bottom: 1px solid #d0d7de; padding-bottom: .3em; }
  pre { background: #f6f8fa; padding: 12px 16px; overflow: auto; border-radius: 6px; }
  code { background: #eff1f3; padding: .15em .35em; border-radius: 4px; font-size: 90%; }
  pre code { background: none; padding: 0; }
  table { border-collapse: collapse; display: block; overflow: auto; }
  th, td { border: 1px solid #d0d7de; padding: 6px 12px; }
  blockquote { margin: 0; padding: 0 1em; color: #59636e; border-left: .25em solid #d0d7de; }
  .anchor { display: none; }
</style></head>
<body>${body}</body></html>`;
}
