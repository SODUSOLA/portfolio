import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { errorResponseSchema, postsResponseSchema, type ManualPost } from '@portfolio/shared';
import type { Db } from './db/client.js';
import { posts as postsTable } from './db/schema.js';
import type { MediumFeedClient, MediumPost } from './lib/medium.js';
import { createPostsRepository } from './repositories/posts.repository.js';
import {
  MEDIUM_MIN_RETRY_MS,
  MEDIUM_TTL_MS,
  POSTS_LIMIT,
  createPostsService,
} from './services/posts.service.js';
import { createTestDb } from './test-utils.js';
import { buildTestApp } from './test-utils.js';
import { loadEnv } from './config/env.js';

// ---------- helpers ----------

const medium = (title: string, day: number): MediumPost => ({
  title,
  url: `https://medium.com/@d/${title.toLowerCase().replace(/\W+/g, '-')}`,
  publishedAt: new Date(Date.UTC(2024, 0, day)),
});

const linkedin = (title: string, publishedAt: string): ManualPost => ({
  title,
  url: `https://www.linkedin.com/posts/${title.toLowerCase().replace(/\W+/g, '-')}`,
  source: 'linkedin',
  publishedAt,
});

/** A controllable Medium client. `next` decides what the following fetch does. */
function fakeMedium() {
  const state: { next: () => Promise<MediumPost[]> } = { next: async () => [] };
  const fetchPosts = vi.fn(() => state.next());
  const client: MediumFeedClient = { fetchPosts };
  return { client, fetchPosts, state };
}

const silentLog = { warn: vi.fn(), info: vi.fn() };

// ---------- service (real SQL on in-memory Postgres, fake Medium, fake clock) ----------

describe('posts service', () => {
  let db: Db;
  let close: () => Promise<void>;
  let clock: number;
  const now = () => new Date(clock);

  beforeAll(async () => {
    ({ db, close } = await createTestDb());
  });
  afterAll(async () => close());
  beforeEach(async () => {
    await db.delete(postsTable);
    clock = Date.UTC(2024, 5, 1, 12, 0, 0);
    silentLog.warn.mockClear();
    silentLog.info.mockClear();
  });

  const build = (opts: { manual?: ManualPost[]; client?: MediumFeedClient | undefined }) =>
    createPostsService({
      repository: createPostsRepository(db),
      manualPosts: opts.manual ?? [],
      medium: opts.client,
      log: silentLog,
      now,
    });

  it('without Medium configured it serves only the manual posts, newest first', async () => {
    const service = build({
      manual: [linkedin('Older', '2024-01-01'), linkedin('Newer', '2024-03-01')],
    });
    const list = await service.list();
    expect(list.map((p) => p.title)).toEqual(['Newer', 'Older']);
    expect(list[0]).toMatchObject({ source: 'linkedin', publishedAt: '2024-03-01T00:00:00.000Z' });
  });

  it('passes relatedProject and tracks through, and leaves the keys off posts without them', async () => {
    const list = await build({
      manual: [
        { ...linkedin('About a project', '2024-03-01'), relatedProject: 'aegis', tracks: ['data'] },
        linkedin('About nothing', '2024-02-01'),
      ],
    }).list();

    expect(list[0]).toMatchObject({ relatedProject: 'aegis', tracks: ['data'] });
    expect(list[1]).not.toHaveProperty('relatedProject');
    expect(list[1]).not.toHaveProperty('tracks');
  });

  it('keeps the platform of hand-kept X and Reddit links', async () => {
    const service = build({
      manual: [
        { ...linkedin('On X', '2024-02-01'), source: 'x', url: 'https://x.com/me/status/1' },
        {
          ...linkedin('On Reddit', '2024-03-01'),
          source: 'reddit',
          url: 'https://www.reddit.com/r/x/comments/1/',
        },
      ],
    });
    const list = await service.list();
    expect(list.map((p) => [p.title, p.source])).toEqual([
      ['On Reddit', 'reddit'],
      ['On X', 'x'],
    ]);
  });

  it('an empty cache waits for the first fetch, then merges Medium with manual posts by date', async () => {
    const { client, fetchPosts, state } = fakeMedium();
    state.next = async () => [medium('Medium Jan 10', 10), medium('Medium Jan 20', 20)];
    const service = build({ manual: [linkedin('LinkedIn Jan 15', '2024-01-15')], client });

    const list = await service.list();

    expect(fetchPosts).toHaveBeenCalledTimes(1);
    expect(list.map((p) => `${p.source}:${p.title}`)).toEqual([
      'medium:Medium Jan 20',
      'linkedin:LinkedIn Jan 15',
      'medium:Medium Jan 10',
    ]);
    expect(postsResponseSchema.safeParse(list).success).toBe(true);
  });

  it('a fresh cache is served without touching Medium', async () => {
    const { client, fetchPosts, state } = fakeMedium();
    state.next = async () => [medium('A', 1)];
    const service = build({ client });

    await service.list();
    clock += MEDIUM_TTL_MS - 1;
    await service.list();

    expect(fetchPosts).toHaveBeenCalledTimes(1);
  });

  it('a stale cache is served immediately and refreshed in the background', async () => {
    const { client, fetchPosts, state } = fakeMedium();
    state.next = async () => [medium('Old', 1)];
    const service = build({ client });
    await service.list();

    clock += MEDIUM_TTL_MS + 1;
    let release!: () => void;
    state.next = () =>
      new Promise((resolve) => {
        release = () => resolve([medium('Old', 1), medium('Brand new', 28)]);
      });

    // The slow refresh is still pending, yet the request returns the cached copy straight away.
    const during = await service.list();
    expect(during.map((p) => p.title)).toEqual(['Old']);
    expect(fetchPosts).toHaveBeenCalledTimes(2);

    release();
    await service.refresh(); // joins the in-flight refresh
    const after = await service.list();
    expect(after.map((p) => p.title)).toEqual(['Brand new', 'Old']);
  });

  it('upserts: a re-fetched article updates its title and is not duplicated', async () => {
    const { client, state } = fakeMedium();
    state.next = async () => [{ ...medium('Draft title', 5), url: 'https://medium.com/@d/same' }];
    const service = build({ client });
    await service.list();

    clock += MEDIUM_TTL_MS + 1;
    state.next = async () => [{ ...medium('Final title', 5), url: 'https://medium.com/@d/same' }];
    void service.list();
    await service.refresh();

    const list = await service.list();
    expect(list.map((p) => p.title)).toEqual(['Final title']);
  });

  it('duplicate urls inside one feed do not break the upsert', async () => {
    const { client, state } = fakeMedium();
    const a = { ...medium('First copy', 5), url: 'https://medium.com/@d/dup' };
    state.next = async () => [a, { ...a, title: 'Second copy' }];
    const list = await build({ client }).list();
    expect(list).toHaveLength(1);
  });

  it('concurrent requests share one fetch (single-flight)', async () => {
    const { client, fetchPosts, state } = fakeMedium();
    state.next = async () => [medium('A', 1)];
    const service = build({ client });

    await Promise.all([service.list(), service.list(), service.list(), service.list()]);

    expect(fetchPosts).toHaveBeenCalledTimes(1);
  });

  it('when Medium fails with an empty cache it still answers (manual posts) and logs a warning', async () => {
    const { client, state } = fakeMedium();
    state.next = async () => {
      throw new Error('boom');
    };
    const service = build({ manual: [linkedin('Only LinkedIn', '2024-02-02')], client });

    const list = await service.list();

    expect(list.map((p) => p.title)).toEqual(['Only LinkedIn']);
    expect(silentLog.warn).toHaveBeenCalledTimes(1);
  });

  it('when Medium fails while stale it keeps serving the cached articles', async () => {
    const { client, state } = fakeMedium();
    state.next = async () => [medium('Cached', 3)];
    const service = build({ client });
    await service.list();

    clock += MEDIUM_TTL_MS + 1;
    state.next = async () => {
      throw new Error('down');
    };
    void service.list();
    await service.refresh();

    expect((await service.list()).map((p) => p.title)).toEqual(['Cached']);
  });

  it('throttles: after a failed attempt Medium is not retried until the minimum gap has passed', async () => {
    const { client, fetchPosts, state } = fakeMedium();
    state.next = async () => {
      throw new Error('down');
    };
    const service = build({ client });

    await service.list(); // attempt 1 (fails, cache still empty)
    await service.list(); // too soon: no new attempt
    await service.list();
    expect(fetchPosts).toHaveBeenCalledTimes(1);

    clock += MEDIUM_MIN_RETRY_MS;
    await service.list(); // the gap has passed
    expect(fetchPosts).toHaveBeenCalledTimes(2);
  });

  it('a feed that is legitimately empty is not re-fetched on every request', async () => {
    const { client, fetchPosts } = fakeMedium(); // default: succeeds with zero posts
    const service = build({ client });

    await service.list();
    clock += MEDIUM_MIN_RETRY_MS * 2;
    await service.list();

    expect(fetchPosts).toHaveBeenCalledTimes(1);
  });

  it('dedupes by url (Medium wins over a manual copy) and caps the list', async () => {
    const dup = medium('Shared article', 9);
    const { client, state } = fakeMedium();
    state.next = async () => [dup];
    const manualDup: ManualPost = {
      ...linkedin('Shared article (LinkedIn)', '2024-01-09'),
      url: dup.url,
    };
    const many = Array.from({ length: POSTS_LIMIT + 5 }, (_, i) =>
      linkedin(`Post ${i}`, `2023-${String((i % 12) + 1).padStart(2, '0')}-01`),
    );

    const list = await build({ manual: [manualDup, ...many], client }).list();

    expect(list).toHaveLength(POSTS_LIMIT);
    expect(list.filter((p) => p.url === dup.url)).toEqual([
      expect.objectContaining({ source: 'medium' }),
    ]);
  });
});

// ---------- HTTP route ----------

describe('GET /v1/posts', () => {
  it('returns the merged list with a cache header and no error when Medium is down', async () => {
    const { client, state } = fakeMedium();
    state.next = async () => {
      throw new Error('medium is down');
    };
    const { app } = await buildTestApp({
      medium: client,
      content: {
        ...(await import('./repositories/content.repository.js')).loadContent(),
        posts: [linkedin('From LinkedIn', '2024-04-04')],
      },
    });
    try {
      const res = await app.inject({ method: 'GET', url: '/v1/posts' });
      expect(res.statusCode).toBe(200);
      expect(res.headers['cache-control']).toBe('public, max-age=300');
      const body = postsResponseSchema.parse(res.json());
      expect(body.map((p) => p.title)).toEqual(['From LinkedIn']);
    } finally {
      await app.close();
    }
  });

  it('returns relatedProject over HTTP', async () => {
    const good = (await import('./repositories/content.repository.js')).loadContent();
    const { app } = await buildTestApp({
      content: {
        ...good,
        posts: [{ ...linkedin('About AEGIS', '2024-04-04'), relatedProject: 'aegis' }],
      },
    });
    try {
      const res = await app.inject({ method: 'GET', url: '/v1/posts' });
      expect(postsResponseSchema.parse(res.json())[0]?.relatedProject).toBe('aegis');
    } finally {
      await app.close();
    }
  });

  it('with no MEDIUM_USERNAME it never calls the network and lists manual posts', async () => {
    const fetchSpy = vi.spyOn(globalThis, 'fetch');
    const { app } = await buildTestApp();
    try {
      const res = await app.inject({ method: 'GET', url: '/v1/posts' });
      expect(res.statusCode).toBe(200);
      expect(postsResponseSchema.safeParse(res.json()).success).toBe(true);
      expect(fetchSpy).not.toHaveBeenCalled();
    } finally {
      fetchSpy.mockRestore();
      await app.close();
    }
  });

  it('only allows GET', async () => {
    const { app } = await buildTestApp();
    try {
      const res = await app.inject({ method: 'POST', url: '/v1/posts', payload: {} });
      expect(res.statusCode).toBe(404);
      expect(errorResponseSchema.safeParse(res.json()).success).toBe(true);
    } finally {
      await app.close();
    }
  });
});

describe('MEDIUM_USERNAME env', () => {
  it('accepts a handle with or without a leading @, and treats blank as unset', () => {
    expect(loadEnv({ MEDIUM_USERNAME: '@daniel.o' }).MEDIUM_USERNAME).toBe('daniel.o');
    expect(loadEnv({ MEDIUM_USERNAME: 'daniel' }).MEDIUM_USERNAME).toBe('daniel');
    expect(loadEnv({ MEDIUM_USERNAME: '' }).MEDIUM_USERNAME).toBeUndefined();
  });

  it('rejects characters that could change the feed URL', () => {
    for (const bad of ['a/b', 'a?x=1', 'a b', '../x', '@']) {
      expect(() => loadEnv({ MEDIUM_USERNAME: bad })).toThrow(/MEDIUM_USERNAME/);
    }
  });
});
