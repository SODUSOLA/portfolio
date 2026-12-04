import type { FastifyBaseLogger } from 'fastify';
import type { ManualPost, Post } from '@portfolio/shared';
import type { PostRow } from '../db/schema.js';
import type { MediumFeedClient } from '../lib/medium.js';
import type { PostsRepository } from '../repositories/posts.repository.js';

/** The list is capped so a response can never grow without bound. */
export const POSTS_LIMIT = 50;
/** Medium rows older than this are refreshed (in the background). */
export const MEDIUM_TTL_MS = 60 * 60 * 1000;
/** Never contact Medium more than once per this long, even while failing or the cache is empty. */
export const MEDIUM_MIN_RETRY_MS = 60 * 1000;

const fromRow = (row: PostRow): Post => ({
  title: row.title,
  url: row.url,
  source: row.source,
  publishedAt: row.publishedAt.toISOString(),
});

// Manual posts only know a calendar date; pin it to midnight UTC so it fits the same field.
const fromManual = (post: ManualPost): Post => ({
  title: post.title,
  url: post.url,
  source: post.source,
  publishedAt: `${post.publishedAt}T00:00:00.000Z`,
  // Both left off entirely when unset, so a post without them looks exactly as it did before.
  ...(post.relatedProject ? { relatedProject: post.relatedProject } : {}),
  ...(post.tracks ? { tracks: post.tracks } : {}),
});

export interface PostsServiceDeps {
  repository: PostsRepository;
  /** Hand-maintained links from `content/posts.json`. */
  manualPosts: ManualPost[];
  /** Undefined when `MEDIUM_USERNAME` is not set: the list is then manual posts only. */
  medium?: MediumFeedClient | undefined;
  log: Pick<FastifyBaseLogger, 'warn' | 'info'>;
  /** Injectable clock so tests can fast-forward past the TTL. */
  now?: () => Date;
}

/**
 * Blog posts = Medium (RSS, cached in Postgres) + manual links (LinkedIn, X, Reddit), newest first.
 *
 * Caching strategy ("stale-while-revalidate"):
 *   - cache empty            -> wait for one fetch, so the very first visitor still sees posts
 *   - cache older than 1 hour -> answer immediately from the cache, refresh in the background
 *   - cache fresh            -> no network at all
 * A failing or slow Medium therefore never breaks or delays the page once anything is cached, and
 * it never produces an error response: failures are logged and the cached posts are served.
 */
export function createPostsService(deps: PostsServiceDeps) {
  const { repository, manualPosts, medium, log } = deps;
  const now = deps.now ?? (() => new Date());

  let inFlight: Promise<void> | undefined;
  let lastAttemptAt: number | undefined;
  let lastSuccessAt: number | undefined;

  /**
   * Fetch the feed and save it. Never rejects. Safe to call from many requests at once:
   *  - while a fetch is running, callers share it (single-flight), and
   *  - after an attempt (success OR failure) no new one starts for MEDIUM_MIN_RETRY_MS.
   */
  function refresh(): Promise<void> {
    if (!medium) return Promise.resolve();
    if (inFlight) return inFlight;
    const startedAt = now().getTime();
    if (lastAttemptAt !== undefined && startedAt - lastAttemptAt < MEDIUM_MIN_RETRY_MS) {
      return Promise.resolve();
    }
    lastAttemptAt = startedAt;

    inFlight = (async () => {
      try {
        const fetched = await medium.fetchPosts();
        await repository.upsertMany(
          fetched.map((post) => ({ ...post, source: 'medium' as const })),
          now(),
        );
        lastSuccessAt = now().getTime();
        log.info({ count: fetched.length }, 'Medium feed refreshed');
      } catch (error) {
        // Deliberately swallowed: the caller falls back to whatever is cached.
        log.warn({ err: error }, 'Medium feed refresh failed; serving cached posts');
      } finally {
        inFlight = undefined;
      }
    })();
    return inFlight;
  }

  /** Decide whether a refresh is needed, and whether the caller has to wait for it. */
  async function ensureFresh(): Promise<void> {
    if (!medium) return;
    const saved = await repository.lastFetchedAt('medium');
    // An in-memory success also counts, so a feed that is legitimately empty (nothing saved to
    // the table) is not re-fetched on every request.
    const lastFetched = Math.max(saved?.getTime() ?? 0, lastSuccessAt ?? 0) || undefined;

    if (lastFetched === undefined) {
      await refresh(); // nothing cached: wait, there is nothing else to show
    } else if (now().getTime() - lastFetched >= MEDIUM_TTL_MS) {
      void refresh(); // stale: serve what we have, update for the next visitor
    }
  }

  return {
    refresh,

    async list(): Promise<Post[]> {
      await ensureFresh();

      const cached = medium
        ? (await repository.listBySource('medium', POSTS_LIMIT)).map(fromRow)
        : [];
      // Medium first so that if a hand-kept link duplicates an article, the fresh copy wins.
      const merged = new Map<string, Post>();
      for (const post of [...cached, ...manualPosts.map(fromManual)]) {
        if (!merged.has(post.url)) merged.set(post.url, post);
      }

      return [...merged.values()]
        .sort(
          (a, b) => b.publishedAt.localeCompare(a.publishedAt) || a.title.localeCompare(b.title),
        )
        .slice(0, POSTS_LIMIT);
    },
  };
}

export type PostsService = ReturnType<typeof createPostsService>;
