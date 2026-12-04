import type { Profile } from '@portfolio/shared';

/**
 * Public address of the deployed site, used for canonical links, Open Graph URLs, the sitemap and
 * robots.txt. Set `NEXT_PUBLIC_SITE_URL` in production (e.g. https://danielodusola.dev).
 */
export function normaliseSiteUrl(value: string | undefined): string {
  return (value?.trim() || 'http://localhost:3000').replace(/\/+$/, '');
}

export const SITE_URL = normaliseSiteUrl(process.env.NEXT_PUBLIC_SITE_URL);

/** Profile text that still says `TODO:` must never leak into search results or link previews. */
export function isPlaceholder(text: string): boolean {
  return /^\s*TODO\b/.test(text);
}

const MAX_DESCRIPTION = 160;

function truncate(text: string, max: number): string {
  if (text.length <= max) return text;
  // Cut at a word boundary and add an ellipsis, so a preview never ends mid-word.
  return `${text.slice(0, max - 1).replace(/\s+\S*$/, '')}…`;
}

/** `Name | Headline`, or `Name | Portfolio` while the headline is still a TODO. */
export function seoTitle(profile: Profile): string {
  return `${profile.name} | ${isPlaceholder(profile.headline) ? 'Portfolio' : profile.headline}`;
}

/** Best real sentence we have: the short bio, else the tagline, else a generic line. */
export function seoDescription(profile: Profile): string {
  const candidate = [profile.shortBio, profile.tagline].find((text) => !isPlaceholder(text));
  return truncate(
    candidate ?? `Portfolio of ${profile.name}: backend engineering and data science projects.`,
    MAX_DESCRIPTION,
  );
}

/** schema.org `Person` data, so search engines can tell who this site is about. */
export function personJsonLd(profile: Profile): Record<string, unknown> {
  return {
    '@context': 'https://schema.org',
    '@type': 'Person',
    name: profile.name,
    alternateName: profile.preferredName,
    url: SITE_URL,
    description: seoDescription(profile),
    sameAs: [profile.links.github, profile.links.linkedin, profile.links.medium].filter(
      (url): url is string => Boolean(url),
    ),
  };
}

/**
 * JSON for a `<script type="application/ld+json">`. `<` is escaped so no value, even one that
 * contains `</script>`, can close the tag early.
 */
export function serializeJsonLd(data: unknown): string {
  return JSON.stringify(data).replace(/</g, '\\u003c');
}
