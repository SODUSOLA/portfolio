import { describe, expect, it } from 'vitest';
import { profile } from '@/test/fixtures';
import {
  isPlaceholder,
  normaliseSiteUrl,
  personJsonLd,
  seoDescription,
  seoTitle,
  serializeJsonLd,
} from './site';

describe('normaliseSiteUrl', () => {
  it('drops trailing slashes and defaults to localhost', () => {
    expect(normaliseSiteUrl('https://example.dev///')).toBe('https://example.dev');
    expect(normaliseSiteUrl(undefined)).toBe('http://localhost:3000');
    expect(normaliseSiteUrl('   ')).toBe('http://localhost:3000');
  });
});

describe('placeholders never reach search results or link previews', () => {
  const todo = { ...profile, headline: 'TODO: headline', shortBio: 'TODO: bio', tagline: 'TODO' };

  it('recognises TODO text', () => {
    expect(isPlaceholder('TODO: write this')).toBe(true);
    expect(isPlaceholder('Todo list app')).toBe(false); // real text that merely starts with "Todo"
    expect(isPlaceholder('Backend engineer')).toBe(false);
  });

  it('title falls back to "Portfolio" and the description to a generic line', () => {
    expect(seoTitle(todo)).toBe('Oluwasemilore Odusola | Portfolio');
    expect(seoDescription(todo)).toBe(
      'Portfolio of Oluwasemilore Odusola: backend engineering and data science projects.',
    );
  });

  it('uses the real headline, then the short bio, then the tagline', () => {
    expect(seoTitle(profile)).toBe('Oluwasemilore Odusola | Engineer');
    expect(seoDescription(profile)).toBe('Short bio text');
    expect(seoDescription({ ...profile, shortBio: 'TODO: bio' })).toBe('Combined tagline');
  });

  it('cuts a long description at a word boundary within 160 characters', () => {
    const long = { ...profile, shortBio: 'word '.repeat(80).trim() };
    const text = seoDescription(long);
    expect(text.length).toBeLessThanOrEqual(160);
    expect(text.endsWith('…')).toBe(true);
    expect(text.slice(0, -1).endsWith('wor')).toBe(false);
  });
});

describe('JSON-LD', () => {
  it('describes the person with their profile links', () => {
    const data = personJsonLd(profile);
    expect(data).toMatchObject({
      '@type': 'Person',
      name: 'Oluwasemilore Odusola',
      sameAs: [profile.links.github, profile.links.linkedin, profile.links.medium],
    });
  });

  it('leaves out the Medium link when there is none, and never publishes the email', () => {
    const { medium: _medium, ...links } = profile.links;
    const data = personJsonLd({ ...profile, links });
    expect((data.sameAs as string[]).length).toBe(2);
    expect(JSON.stringify(data)).not.toContain(profile.email);
    // No employer or job title is published (the visible site doesn't show one either).
    expect(data).not.toHaveProperty('worksFor');
    expect(data).not.toHaveProperty('jobTitle');
  });

  it('cannot be broken out of its <script> tag', () => {
    const json = serializeJsonLd({ name: '</script><script>alert(1)</script>' });
    expect(json).not.toContain('<');
    expect(JSON.parse(json).name).toBe('</script><script>alert(1)</script>');
  });
});
