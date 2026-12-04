import { z } from 'zod';

/**
 * Guestbook contract (spec §4, §9, §10), shared by the API (validation) and the web app (the form
 * and the response types).
 */

/**
 * Normalise visitor text: drop invisible control characters (NUL, escape codes, ...) but keep
 * newlines and tabs, then trim the ends.
 *
 * We deliberately do NOT HTML-escape here. The API stores and returns the text exactly as typed,
 * and the web app renders it as plain text (React escapes by default), so `<b>hi</b>` shows up
 * literally and can never run as markup (spec §10: "render as plain text only, never as HTML").
 * Escaping on the way in would double-escape the text later.
 */
export function cleanText(value: string): string {
  // eslint-disable-next-line no-control-regex -- stripping control characters is the whole point
  return value.replace(/[\u0000-\u0008\u000B-\u001F\u007F]/g, '').trim();
}

/**
 * Required text field with a hard length limit. Length is counted AFTER cleaning, so padding a
 * message with spaces or control characters can't sneak past the limit. (JS counts UTF-16 units,
 * Postgres counts characters, so JS is never looser than the `varchar(n)` column.)
 * `min` defaults to 1 ("required"); the order form asks for longer minimums on some fields.
 */
export const boundedText = (max: number, min = 1) =>
  z
    .string()
    // Cheap size cap BEFORE cleaning so a multi-megabyte string isn't processed at all.
    .max(max * 4, `Must be at most ${max} characters`)
    .transform(cleanText)
    .pipe(
      z
        .string()
        .min(min, min === 1 ? 'Required' : `Must be at least ${min} characters`)
        .max(max, `Must be at most ${max} characters`),
    );

// ---------- status ----------

/** Keep in sync with the Postgres enum; `guestbook` tests assert they are equal. */
export const GUESTBOOK_STATUSES = ['pending', 'approved', 'rejected'] as const;
export const guestbookStatusSchema = z.enum(GUESTBOOK_STATUSES);
export type GuestbookStatus = z.infer<typeof guestbookStatusSchema>;

// ---------- POST /v1/guestbook ----------

export const GUESTBOOK_NAME_MAX = 40;
export const GUESTBOOK_MESSAGE_MAX = 280;

export const createGuestbookEntrySchema = z.object({
  name: boundedText(GUESTBOOK_NAME_MAX),
  message: boundedText(GUESTBOOK_MESSAGE_MAX),
  /**
   * Honeypot. Real visitors never see this field (the form hides it), so it is always empty.
   * Bots that fill every input reveal themselves. Optional so a well-behaved client may omit it.
   */
  website: z.string().max(1000).optional().default(''),
  /** Cloudflare Turnstile token produced by the widget in the browser. */
  turnstileToken: z.string().min(1, 'Required').max(2048),
});
export type CreateGuestbookEntryInput = z.infer<typeof createGuestbookEntrySchema>;

/** Response of `POST /v1/guestbook`: always "pending", even for honeypot hits. */
export const createGuestbookEntryResponseSchema = z.object({ status: z.literal('pending') });
export type CreateGuestbookEntryResponse = z.infer<typeof createGuestbookEntryResponseSchema>;

// ---------- GET /v1/guestbook (public: approved entries only) ----------

export const guestbookPublicEntrySchema = z.object({
  id: z.uuid(),
  name: z.string(),
  message: z.string(),
  createdAt: z.iso.datetime(),
});
export type GuestbookPublicEntry = z.infer<typeof guestbookPublicEntrySchema>;

// ---------- admin ----------

export const guestbookAdminEntrySchema = guestbookPublicEntrySchema.extend({
  status: guestbookStatusSchema,
});
export type GuestbookAdminEntry = z.infer<typeof guestbookAdminEntrySchema>;

/** `GET /v1/admin/guestbook?status=pending` (defaults to pending: the moderation queue). */
export const adminGuestbookQuerySchema = z.object({
  status: guestbookStatusSchema.default('pending'),
});

/** `PATCH /v1/admin/guestbook/:id` */
export const adminGuestbookUpdateSchema = z.object({ status: guestbookStatusSchema });

/** `:id` route parameter. */
export const idParamSchema = z.object({ id: z.uuid() });
