import { contentSchema, type Content } from '@portfolio/shared';
// Static JSON is imported (not read with fs) so `tsc` copies the files into `dist/` and the
// production build needs no extra copy step. `with { type: 'json' }` is required by Node's ESM.
import profile from '../content/profile.json' with { type: 'json' };
import projects from '../content/projects.json' with { type: 'json' };
import experience from '../content/experience.json' with { type: 'json' };
import skills from '../content/skills.json' with { type: 'json' };
import achievements from '../content/achievements.json' with { type: 'json' };
import certifications from '../content/certifications.json' with { type: 'json' };
import posts from '../content/posts.json' with { type: 'json' };
import changelog from '../content/changelog.json' with { type: 'json' };
import followalongs from '../content/followalongs.json' with { type: 'json' };

/**
 * Repository for the static content (spec §8). In the layering `routes -> services -> repositories`
 * this is the "data access" layer for everything that lives in JSON instead of Postgres.
 * (The Drizzle repositories for guestbook/posts/orders arrive in step 3+.)
 */
const rawContent = {
  profile,
  projects,
  experience,
  skills,
  achievements,
  certifications,
  posts,
  changelog,
  followalongs,
};

/**
 * Validate the raw JSON against the shared Zod schemas and return typed content.
 * Called once at startup, so a bad edit to a JSON file stops the server from booting
 * (with the exact file and field named) instead of breaking a page later.
 *
 * `raw` is a parameter so tests can feed in broken data.
 */
export function loadContent(raw: unknown = rawContent): Content {
  const result = contentSchema.safeParse(raw);
  if (!result.success) {
    const details = result.error.issues
      .map((issue) => {
        // The first path segment is the content key, which is also the file name.
        const [file, ...rest] = issue.path;
        return `  - content/${String(file)}.json -> ${rest.join('.') || '(root)'}: ${issue.message}`;
      })
      .join('\n');
    throw new Error(`Invalid portfolio content:\n${details}`);
  }
  return result.data;
}
