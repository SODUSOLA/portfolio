import { describe, expect, it } from 'vitest';
import { POST_SOURCES, POST_SOURCE_LABELS, postSchema, postsResponseSchema } from './posts.js';

const valid = {
  title: 'Hello',
  url: 'https://medium.com/@me/hello-123',
  source: 'medium',
  publishedAt: '2024-05-01T10:00:00.000Z',
};

describe('postSchema', () => {
  it('accepts a valid post', () => {
    expect(postSchema.safeParse(valid).success).toBe(true);
  });

  it('only allows the known sources', () => {
    expect(POST_SOURCES).toEqual(['medium', 'linkedin', 'x', 'reddit']);
    expect(postSchema.safeParse({ ...valid, source: 'facebook' }).success).toBe(false);
  });

  it('has a display label for every source', () => {
    expect(Object.keys(POST_SOURCE_LABELS).sort()).toEqual([...POST_SOURCES].sort());
  });

  it('requires a full ISO timestamp (a bare date is rejected)', () => {
    expect(postSchema.safeParse({ ...valid, publishedAt: '2024-05-01' }).success).toBe(false);
  });

  it('rejects non-http(s) urls and empty titles', () => {
    expect(postSchema.safeParse({ ...valid, url: 'javascript:alert(1)' }).success).toBe(false);
    expect(postSchema.safeParse({ ...valid, title: '' }).success).toBe(false);
  });

  it('postsResponseSchema is a list of posts', () => {
    expect(postsResponseSchema.safeParse([valid, valid]).success).toBe(true);
    expect(postsResponseSchema.safeParse([{ nope: 1 }]).success).toBe(false);
  });
});
