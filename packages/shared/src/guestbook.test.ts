import { describe, expect, it } from 'vitest';
import {
  adminGuestbookQuerySchema,
  adminGuestbookUpdateSchema,
  cleanText,
  createGuestbookEntrySchema,
  idParamSchema,
} from './guestbook.js';

const valid = { name: 'Ada', message: 'Hello there!', turnstileToken: 'tok' };

describe('cleanText', () => {
  it('trims, strips control characters, keeps newlines and tabs', () => {
    expect(cleanText('  hi\u0000 there\u0007  ')).toBe('hi there');
    expect(cleanText('line1\nline2\tend')).toBe('line1\nline2\tend');
  });

  it('does NOT HTML-escape (rendering as plain text is the web app job)', () => {
    expect(cleanText('<b>hi</b> & bye')).toBe('<b>hi</b> & bye');
  });
});

describe('createGuestbookEntrySchema', () => {
  it('accepts a valid entry; honeypot defaults to an empty string', () => {
    const parsed = createGuestbookEntrySchema.parse(valid);
    expect(parsed.website).toBe('');
    expect(parsed.name).toBe('Ada');
  });

  it('trims name and message', () => {
    const parsed = createGuestbookEntrySchema.parse({ ...valid, name: '  Ada  ', message: ' hi ' });
    expect(parsed.name).toBe('Ada');
    expect(parsed.message).toBe('hi');
  });

  it('enforces the limits after cleaning: 40 / 280 allowed, 41 / 281 rejected', () => {
    expect(createGuestbookEntrySchema.safeParse({ ...valid, name: 'x'.repeat(40) }).success).toBe(
      true,
    );
    expect(createGuestbookEntrySchema.safeParse({ ...valid, name: 'x'.repeat(41) }).success).toBe(
      false,
    );
    expect(
      createGuestbookEntrySchema.safeParse({ ...valid, message: 'x'.repeat(280) }).success,
    ).toBe(true);
    expect(
      createGuestbookEntrySchema.safeParse({ ...valid, message: 'x'.repeat(281) }).success,
    ).toBe(false);
  });

  it('padding with spaces cannot sneak past the limit, and still fits when padded under it', () => {
    expect(
      createGuestbookEntrySchema.safeParse({ ...valid, name: `${' '.repeat(30)}Ada` }).success,
    ).toBe(true); // trims to "Ada"
    expect(
      createGuestbookEntrySchema.safeParse({ ...valid, name: 'x'.repeat(41) + ' '.repeat(5) })
        .success,
    ).toBe(false); // still 41 after trimming
  });

  it('rejects empty / whitespace-only / control-only values and a missing token', () => {
    expect(createGuestbookEntrySchema.safeParse({ ...valid, name: '   ' }).success).toBe(false);
    expect(
      createGuestbookEntrySchema.safeParse({ ...valid, message: '\u0000\u0001' }).success,
    ).toBe(false);
    expect(createGuestbookEntrySchema.safeParse({ ...valid, turnstileToken: '' }).success).toBe(
      false,
    );
    expect(createGuestbookEntrySchema.safeParse({ name: 'a', message: 'b' }).success).toBe(false);
  });

  it('rejects non-string values', () => {
    expect(createGuestbookEntrySchema.safeParse({ ...valid, name: 123 }).success).toBe(false);
    expect(createGuestbookEntrySchema.safeParse({ ...valid, message: { a: 1 } }).success).toBe(
      false,
    );
  });

  it('strips unknown keys instead of passing them through', () => {
    const parsed = createGuestbookEntrySchema.parse({ ...valid, status: 'approved', id: 'x' });
    expect(parsed).not.toHaveProperty('status');
    expect(parsed).not.toHaveProperty('id');
  });
});

describe('admin schemas', () => {
  it('query status defaults to pending and rejects unknown values', () => {
    expect(adminGuestbookQuerySchema.parse({}).status).toBe('pending');
    expect(adminGuestbookQuerySchema.parse({ status: 'approved' }).status).toBe('approved');
    expect(adminGuestbookQuerySchema.safeParse({ status: 'nope' }).success).toBe(false);
  });

  it('update body requires a valid status', () => {
    expect(adminGuestbookUpdateSchema.safeParse({ status: 'rejected' }).success).toBe(true);
    expect(adminGuestbookUpdateSchema.safeParse({}).success).toBe(false);
    expect(adminGuestbookUpdateSchema.safeParse({ status: 'deleted' }).success).toBe(false);
  });

  it(':id must be a uuid', () => {
    expect(idParamSchema.safeParse({ id: '00000000-0000-4000-8000-000000000000' }).success).toBe(
      true,
    );
    expect(idParamSchema.safeParse({ id: '123' }).success).toBe(false);
  });
});
