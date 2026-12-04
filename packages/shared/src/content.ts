import { z } from 'zod';
import { manualPostSourceSchema } from './posts.js';
import { optionalTracks, trackSchema } from './tracks.js';

/**
 * Schemas for the static portfolio content (`apps/api/src/content/*.json`, spec §8).
 *
 * They do double duty:
 *   1. the API validates the JSON files with them at startup (bad content => the server refuses
 *      to boot, instead of serving broken pages);
 *   2. web and api share the inferred types, so the UI is typed against the real contract.
 *
 * `z.strictObject` rejects unknown keys, which catches typos in hand-edited JSON
 * (e.g. "sumary" instead of "summary") rather than silently ignoring them.
 */

// ---------- small building blocks ----------

/** http(s) only. Zod's plain `z.url()` would also accept `javascript:` links, which we never want in an href. */
const httpUrl = z.url({ protocol: /^https?$/ });

/** A full http(s) URL or a same-site path such as `/resume.pdf`. */
const urlOrPath = z.union([
  httpUrl,
  z.string().regex(/^\/\S*$/, 'Expected an http(s) URL or a /path'),
]);

const nonEmpty = z.string().trim().min(1);

/** URL-safe identifier, e.g. `my-project`. */
const slug = z
  .string()
  .regex(/^[a-z0-9]+(?:-[a-z0-9]+)*$/, 'Use lowercase letters, digits and dashes');

/** `2025` or `2025-03`. Experience dates are intentionally coarse. */
const partialDate = z.string().regex(/^\d{4}(-(0[1-9]|1[0-2]))?$/, 'Use YYYY or YYYY-MM');

// ---------- tracks (Spec Amendment 1; the schema itself is in tracks.ts) ----------

/** Query string accepted by every list endpoint: `?track=backend|data` (absent = everything). */
export const trackQuerySchema = z.object({ track: trackSchema.optional() });
export type TrackQuery = z.infer<typeof trackQuerySchema>;

const resumeSchema = z.strictObject({ label: nonEmpty, url: urlOrPath });

/**
 * One icon link in the hero (Simple View amendment §E). `icon` is a closed list because the page
 * has to draw each one. Email is not listed here: the page takes it from `profile.email`, so the
 * address lives in one place.
 */
export const socialSchema = z.strictObject({
  label: nonEmpty, // the link's accessible name, e.g. "GitHub"
  url: httpUrl,
  icon: z.enum(['github', 'linkedin', 'medium']),
});
export type Social = z.infer<typeof socialSchema>;

// ---------- profile ----------

export const profileSchema = z.strictObject({
  name: nonEmpty, // legal name
  preferredName: nonEmpty, // what people call him
  headline: nonEmpty, // e.g. "Backend / full-stack engineer"
  tagline: nonEmpty, // combined tagline, used when no track is selected ("All")
  taglines: z.strictObject({ backend: nonEmpty, dataScience: nonEmpty }), // per track
  // The full-screen welcome (Amendment 4) shows the name, then these two lines. Both are optional:
  // a line that is missing is simply not shown, so nothing has to be invented to launch.
  welcome: z
    .strictObject({
      role: nonEmpty.optional(), // e.g. "Software engineer"
      tagline: nonEmpty.optional(), // e.g. "Code is poetry."
    })
    .optional(),
  shortBio: nonEmpty, // hero section
  bio: z.array(nonEmpty).min(1), // About section: one string per paragraph
  location: nonEmpty,
  availability: nonEmpty.optional(), // e.g. "Available for remote work"
  email: z.email(),
  // PDFs live in apps/web/public/resumes/. Keys follow the CV names ("dataScience"), not the
  // track value ("data").
  resumes: z.strictObject({ backend: resumeSchema, dataScience: resumeSchema }),
  links: z.strictObject({
    github: httpUrl,
    linkedin: httpUrl,
    medium: httpUrl.optional(),
  }),
  tags: z.array(nonEmpty), // "tag pills" in About
  // Both default to empty, so the page hides the line or row until there is something to show.
  interests: z.array(nonEmpty).default([]), // the line between the two rules in the hero
  socials: z.array(socialSchema).default([]),
  techChips: z.array(nonEmpty), // floating chips in the hero
  education: z.strictObject({
    school: nonEmpty,
    degree: nonEmpty,
    period: nonEmpty, // free text, e.g. "Expected 2028"
    note: nonEmpty.optional(),
  }),
});
export type Profile = z.infer<typeof profileSchema>;

// ---------- projects ----------

export const diagramSchema = z
  .strictObject({
    nodes: z
      .array(
        z.strictObject({
          id: nonEmpty,
          label: nonEmpty,
          x: z.number(),
          y: z.number(),
        }),
      )
      .min(1),
    edges: z.array(z.strictObject({ from: nonEmpty, to: nonEmpty })),
  })
  // Zod checks each field's shape; this adds the cross-field rule: edges must point at real nodes.
  .superRefine((diagram, ctx) => {
    const ids = new Set<string>();
    diagram.nodes.forEach((node, index) => {
      if (ids.has(node.id)) {
        ctx.addIssue({
          code: 'custom',
          message: `Duplicate node id "${node.id}"`,
          path: ['nodes', index, 'id'],
        });
      }
      ids.add(node.id);
    });
    diagram.edges.forEach((edge, index) => {
      for (const end of ['from', 'to'] as const) {
        if (!ids.has(edge[end])) {
          ctx.addIssue({
            code: 'custom',
            message: `Edge references unknown node "${edge[end]}"`,
            path: ['edges', index, end],
          });
        }
      }
    });
  });
export type Diagram = z.infer<typeof diagramSchema>;

export const projectStatusSchema = z.enum([
  'live', // deployed and reachable
  'completed', // finished / delivered, no public deployment
  'in-progress',
  'hackathon-build',
  'demo-down',
]);
export type ProjectStatus = z.infer<typeof projectStatusSchema>;

export const projectSchema = z.strictObject({
  slug,
  title: nonEmpty,
  summary: nonEmpty, // one-liner
  problem: nonEmpty,
  role: nonEmpty.optional(), // "what I built": shown in the "peek inside" expand
  outcome: nonEmpty,
  status: projectStatusSchema,
  stack: z.array(nonEmpty).min(1),
  links: z.strictObject({ github: httpUrl.optional(), live: httpUrl.optional() }),
  diagram: diagramSchema.optional(), // canvas view only; the mobile view ignores it
  startedAt: partialDate.optional(), // when the work began (YYYY-MM), e.g. from the repo's creation date
  tracks: z.array(trackSchema).min(1), // required: every project belongs to at least one track
  featured: z.boolean().optional(),
  // Display position among featured projects, per track (1 = first). Only used with `?track=`.
  featuredOrder: z
    .strictObject({
      backend: z.number().int().positive().optional(),
      data: z.number().int().positive().optional(),
    })
    .optional(),
});
export type Project = z.infer<typeof projectSchema>;

// ---------- experience ----------

export const experienceEntrySchema = z.strictObject({
  id: slug,
  role: nonEmpty,
  org: nonEmpty,
  start: partialDate,
  end: partialDate.nullable(), // null = current
  bullets: z.array(nonEmpty).min(1),
  tracks: optionalTracks,
});
export type ExperienceEntry = z.infer<typeof experienceEntrySchema>;

// ---------- skills ----------

/** `GET /v1/skills` returns an array of these ("grouped by category"). */
export const skillCategorySchema = z.strictObject({
  category: nonEmpty,
  skills: z.array(nonEmpty).min(1),
  tracks: optionalTracks, // lets the UI emphasise the categories relevant to the selected track
});
export type SkillCategory = z.infer<typeof skillCategorySchema>;

// ---------- achievements & certifications ----------

export const achievementSchema = z.strictObject({
  id: slug,
  title: nonEmpty,
  issuer: nonEmpty, // organiser / awarding body
  year: z.number().int().min(1990).max(2100),
  description: nonEmpty,
  tracks: optionalTracks,
});
export type Achievement = z.infer<typeof achievementSchema>;

export const certificationSchema = z.strictObject({
  id: slug,
  title: nonEmpty,
  issuer: nonEmpty,
  year: z.number().int().min(1990).max(2100).optional(), // omitted when not known yet
  description: nonEmpty.optional(),
  credentialId: nonEmpty.optional(),
  credentialUrl: httpUrl.optional(),
  image: urlOrPath.optional(), // certificate / badge picture, e.g. /certificates/x.png (served by apps/web)
  tracks: optionalTracks,
});
export type Certification = z.infer<typeof certificationSchema>;

// ---------- career changelog (Simple View amendment §D8, §E) ----------

/** `MAJOR.MINOR.PATCH`: major = new role or phase, minor = project or product, patch = certificate. */
const semver = z
  .string()
  .regex(/^(0|[1-9]\d*)\.(0|[1-9]\d*)\.(0|[1-9]\d*)$/, 'Use MAJOR.MINOR.PATCH, e.g. 2.1.0');

/**
 * A release date can be as coarse as the source is: `2025`, `2025-06` or `2025-06-28`.
 * Most CV entries give only a year or a month, and a day must never be made up to fill the field.
 */
const releaseDate = z.union([partialDate, z.iso.date()], {
  error: 'Use YYYY, YYYY-MM or YYYY-MM-DD',
});

/** The lines under one Keep a Changelog heading. Left out means empty, and empty is not shown. */
const changes = z.array(nonEmpty).default([]);

/** The version of what is planned or under way: Keep a Changelog's `[Unreleased]`. */
export const UNRELEASED = 'Unreleased';

export const changelogReleaseSchema = z
  .strictObject({
    version: z.union([z.literal(UNRELEASED), semver], {
      error: `Use MAJOR.MINOR.PATCH, e.g. 2.1.0, or "${UNRELEASED}"`,
    }),
    date: releaseDate.optional(), // every release has one; `Unreleased` has none yet
    title: nonEmpty.optional(),
    added: changes,
    changed: changes,
    deprecated: changes,
    removed: changes,
    fixed: changes,
    tracks: optionalTracks,
  })
  .superRefine((release, ctx) => {
    if ((release.version === UNRELEASED) === (release.date === undefined)) return;
    ctx.addIssue({
      code: 'custom',
      message:
        release.version === UNRELEASED
          ? `"${UNRELEASED}" has no date yet`
          : 'A release needs a date',
      path: ['date'],
    });
  });
export type ChangelogRelease = z.infer<typeof changelogReleaseSchema>;

/** Versions double as page anchors (`#v2-0-0`), so each may appear only once. */
export const changelogSchema = z
  .array(changelogReleaseSchema)
  .refine((releases) => new Set(releases.map((r) => r.version)).size === releases.length, {
    message: 'Changelog versions must be unique',
  });

// ---------- follow-alongs: forked tutorial repos (Simple View amendment §D7, §E) ----------

export const followAlongSchema = z.strictObject({
  slug,
  title: nonEmpty,
  description: nonEmpty,
  tags: z.array(nonEmpty),
  original: z.strictObject({ author: nonEmpty, url: httpUrl }), // credit to the creator
  repo: httpUrl, // Daniel's copy
  tracks: optionalTracks,
});
export type FollowAlong = z.infer<typeof followAlongSchema>;

export const followAlongsSchema = z
  .array(followAlongSchema)
  .refine((entries) => new Set(entries.map((e) => e.slug)).size === entries.length, {
    message: 'Follow-along slugs must be unique',
  });

// ---------- manual blog links (content/posts.json) ----------

/** LinkedIn, X and Reddit posts are links kept by hand (spec §4 "Blog", Amendment 4). */
export const manualPostSchema = z.strictObject({
  title: nonEmpty,
  url: httpUrl,
  source: manualPostSourceSchema,
  publishedAt: z.iso.date(), // YYYY-MM-DD
  relatedProject: slug.optional(), // a project slug, shown as a tag next to the post
  tracks: optionalTracks,
});
export type ManualPost = z.infer<typeof manualPostSchema>;

// ---------- the whole content bundle ----------

/** Shape of everything under `apps/api/src/content/`: one key per JSON file. */
export const contentSchema = z
  .strictObject({
    profile: profileSchema,
    projects: z
      .array(projectSchema)
      .refine((projects) => new Set(projects.map((p) => p.slug)).size === projects.length, {
        message: 'Project slugs must be unique',
      }),
    experience: z.array(experienceEntrySchema),
    skills: z.array(skillCategorySchema),
    achievements: z.array(achievementSchema),
    certifications: z.array(certificationSchema),
    posts: z.array(manualPostSchema),
    changelog: changelogSchema,
    followalongs: followAlongsSchema,
  })
  // A post may only point at a project that exists, so a mistyped slug fails at startup.
  .superRefine((content, ctx) => {
    const slugs = new Set(content.projects.map((p) => p.slug));
    content.posts.forEach((post, index) => {
      if (post.relatedProject && !slugs.has(post.relatedProject)) {
        ctx.addIssue({
          code: 'custom',
          message: `Unknown project slug "${post.relatedProject}"`,
          path: ['posts', index, 'relatedProject'],
        });
      }
    });
  });
export type Content = z.infer<typeof contentSchema>;
