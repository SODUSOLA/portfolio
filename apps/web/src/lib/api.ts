import {
  achievementSchema,
  certificationSchema,
  changelogSchema,
  experienceEntrySchema,
  followAlongsSchema,
  guestbookPublicEntrySchema,
  postsResponseSchema,
  profileSchema,
  projectSchema,
  skillCategorySchema,
  type Achievement,
  type Certification,
  type ChangelogRelease,
  type ExperienceEntry,
  type FollowAlong,
  type GuestbookPublicEntry,
  type Post,
  type Profile,
  type Project,
  type SkillCategory,
} from '@portfolio/shared';
import { z } from 'zod';
import { API_URL } from './config';

/** Thrown when the API can't be reached, answers with an error, or answers with an unexpected shape. */
export class ApiError extends Error {
  constructor(
    message: string,
    readonly status?: number,
    options?: ErrorOptions,
  ) {
    super(message, options);
    this.name = 'ApiError';
  }
}

/** Server components wait at most this long for the API (it may be cold-starting on a free host). */
const TIMEOUT_MS = 10_000;

/**
 * GET `path` from the API, validate the JSON with a shared Zod schema, and return typed data.
 *
 * `revalidate` is Next's ISR: the response is cached and re-fetched in the background at most once
 * per that many seconds, so visitors get a ready-made page without waiting on the API (spec §5).
 *
 * It THROWS on any failure instead of returning empty data. That is deliberate: a thrown error
 * during background revalidation keeps the last good page, whereas "empty" data would be cached
 * as if it were the real page.
 */
export async function apiGet<T>(
  path: string,
  schema: z.ZodType<T>,
  options: { revalidate: number; fetchFn?: typeof fetch },
): Promise<T> {
  const fetchFn = options.fetchFn ?? fetch;
  let response: Response;
  try {
    response = await fetchFn(`${API_URL}${path}`, {
      headers: { accept: 'application/json' },
      next: { revalidate: options.revalidate },
      signal: AbortSignal.timeout(TIMEOUT_MS),
    });
  } catch (error) {
    throw new ApiError(`Could not reach the API at ${API_URL}${path}`, undefined, { cause: error });
  }
  if (!response.ok) {
    throw new ApiError(`API responded with HTTP ${response.status} for ${path}`, response.status);
  }

  const parsed = schema.safeParse(await response.json().catch(() => undefined));
  if (!parsed.success) {
    throw new ApiError(`API response for ${path} has an unexpected shape`, response.status, {
      cause: parsed.error,
    });
  }
  return parsed.data;
}

// Content only changes when Daniel redeploys, so it can be cached for an hour. Posts follow the
// API's own 5 minute cache so a new article shows up soon after the API picks it up.
const CONTENT_REVALIDATE = 3600;
const POSTS_REVALIDATE = 300;
// Approved guestbook notes: the API caches them for 30s, so a minute here keeps moderation snappy.
const GUESTBOOK_REVALIDATE = 60;

/** Just the profile (also used for page metadata; Next de-duplicates identical fetches per render). */
export function getProfile(): Promise<Profile> {
  return apiGet('/v1/profile', profileSchema, { revalidate: CONTENT_REVALIDATE });
}

/** Everything the site renders, fetched once on the server and handed to the client views. */
export interface SiteData {
  profile: Profile;
  projects: Project[];
  experience: ExperienceEntry[];
  skills: SkillCategory[];
  achievements: Achievement[];
  certifications: Certification[];
  posts: Post[];
  followalongs: FollowAlong[];
  /** Newest first. */
  changelog: ChangelogRelease[];
  /** Approved entries only (the API never returns pending ones publicly). */
  guestbook: GuestbookPublicEntry[];
}

/**
 * Fetch every read endpoint in parallel. NOTE: no `?track=` here. The visitor's track lives in
 * their browser (localStorage), which the server can't see, so the server sends everything and the
 * client applies the very same filter the API would (`filterByTrack` from @portfolio/shared).
 * That also means the server-rendered HTML contains all content, which is what SEO wants.
 */
export async function getSiteData(): Promise<SiteData> {
  const content = { revalidate: CONTENT_REVALIDATE };
  const [
    profile,
    projects,
    experience,
    skills,
    achievements,
    certifications,
    posts,
    followalongs,
    changelog,
    guestbook,
  ] = await Promise.all([
    getProfile(),
    apiGet('/v1/projects', z.array(projectSchema), content),
    apiGet('/v1/experience', z.array(experienceEntrySchema), content),
    apiGet('/v1/skills', z.array(skillCategorySchema), content),
    apiGet('/v1/achievements', z.array(achievementSchema), content),
    apiGet('/v1/certifications', z.array(certificationSchema), content),
    apiGet('/v1/posts', postsResponseSchema, { revalidate: POSTS_REVALIDATE }),
    apiGet('/v1/followalongs', followAlongsSchema, content),
    apiGet('/v1/changelog', changelogSchema, content),
    apiGet('/v1/guestbook', z.array(guestbookPublicEntrySchema), {
      revalidate: GUESTBOOK_REVALIDATE,
    }),
  ]);
  return {
    profile,
    projects,
    experience,
    skills,
    achievements,
    certifications,
    posts,
    followalongs,
    changelog,
    guestbook,
  };
}
