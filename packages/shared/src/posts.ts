import { z } from 'zod';
import { optionalTracks } from './tracks.js';

/**
 * Blog posts contract (spec §4 "Blog"): `GET /v1/posts` returns Medium articles (fetched from the
 * RSS feed) and posts on other platforms (links maintained by hand in `content/posts.json`)
 * merged into one list.
 */

/**
 * Platforms with no public feed we can read, so their posts are hand-kept links (Amendment 4:
 * LinkedIn, X and Reddit). Adding a platform here also needs a label in `POST_SOURCE_LABELS`.
 */
export const MANUAL_POST_SOURCES = ['linkedin', 'x', 'reddit'] as const;
export const manualPostSourceSchema = z.enum(MANUAL_POST_SOURCES);
export type ManualPostSource = z.infer<typeof manualPostSourceSchema>;

/**
 * Every platform a post can come from. The Postgres `post_source` enum only has to cover what is
 * CACHED in the database (Medium rows); manual posts are read straight from the JSON file.
 */
export const POST_SOURCES = ['medium', ...MANUAL_POST_SOURCES] as const;
export const postSourceSchema = z.enum(POST_SOURCES);
export type PostSource = z.infer<typeof postSourceSchema>;

/** How each platform is named on the page. */
export const POST_SOURCE_LABELS: Record<PostSource, string> = {
  medium: 'Medium',
  linkedin: 'LinkedIn',
  x: 'X',
  reddit: 'Reddit',
};

export const postSchema = z.object({
  title: z.string().min(1),
  url: z.url({ protocol: /^https?$/ }),
  source: postSourceSchema,
  /** Always a full ISO timestamp (manual posts only know a date, so they are pinned to 00:00 UTC). */
  publishedAt: z.iso.datetime(),
  /** Slug of the project the post is about. Only hand-kept links can carry one. */
  relatedProject: z.string().min(1).optional(),
  /** As on other content: untagged posts (all of Medium's) show under every track. */
  tracks: optionalTracks,
});
export type Post = z.infer<typeof postSchema>;

export const postsResponseSchema = z.array(postSchema);
