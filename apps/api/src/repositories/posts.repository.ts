import { desc, eq, sql } from 'drizzle-orm';
import type { Db } from '../db/client.js';
import { posts, type PostRow } from '../db/schema.js';

/** What the database can hold (the `post_source` enum): not every platform a post can come from. */
type PostSource = PostRow['source'];

/** A post as it arrives from the feed. `fetchedAt` is stamped by the repository, not the caller. */
export interface PostToSave {
  title: string;
  url: string;
  source: PostSource;
  publishedAt: Date;
}

/**
 * The only place that talks to the `posts` table (the Medium cache). No business rules here: when
 * to refresh, how long the cache lives and how posts merge with manual ones is the service's job.
 *
 * Drizzle cheat sheet for the new bit in this file:
 *   db.insert(t).values([...]).onConflictDoUpdate({ target: t.col, set: {...} })
 *     -> INSERT ... ON CONFLICT (col) DO UPDATE SET ...   ("upsert")
 *   `sql\`excluded.col\`` refers to the value we TRIED to insert, so the update can copy it.
 */
export function createPostsRepository(db: Db) {
  return {
    /** Newest first. Served by the `published_at` index. */
    async listBySource(source: PostSource, limit: number): Promise<PostRow[]> {
      return db
        .select()
        .from(posts)
        .where(eq(posts.source, source))
        .orderBy(desc(posts.publishedAt), desc(posts.id))
        .limit(limit);
    },

    /** When the most recent row of this source was refreshed, or `undefined` if there are none. */
    async lastFetchedAt(source: PostSource): Promise<Date | undefined> {
      const [row] = await db
        .select({ latest: sql<Date | null>`max(${posts.fetchedAt})` })
        .from(posts)
        .where(eq(posts.source, source));
      // `max()` over zero rows is NULL. The driver may hand back a Date or an ISO string.
      return row?.latest ? new Date(row.latest) : undefined;
    },

    /**
     * Insert new posts; for urls we already have, refresh title / date and bump `fetched_at`.
     * One statement for the whole batch, so the cache is never left half-updated.
     * Nothing is ever deleted: an article removed from the feed simply stops being refreshed.
     */
    async upsertMany(items: PostToSave[], fetchedAt: Date): Promise<void> {
      // Postgres refuses an upsert that hits the same row twice in one statement, so collapse
      // duplicate urls first (the last one wins).
      const unique = [...new Map(items.map((item) => [item.url, item])).values()];
      if (unique.length === 0) return;
      await db
        .insert(posts)
        .values(unique.map((item) => ({ ...item, fetchedAt })))
        .onConflictDoUpdate({
          target: posts.url,
          set: {
            title: sql`excluded.title`,
            publishedAt: sql`excluded.published_at`,
            fetchedAt: sql`excluded.fetched_at`,
          },
        });
    },
  };
}

export type PostsRepository = ReturnType<typeof createPostsRepository>;
