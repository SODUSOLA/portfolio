import type {
  CreateGuestbookEntryInput,
  CreateGuestbookEntryResponse,
  GuestbookAdminEntry,
  GuestbookPublicEntry,
  GuestbookStatus,
} from '@portfolio/shared';
import type { GuestbookEntry } from '../db/schema.js';
import { AppError } from '../lib/errors.js';
import type { TurnstileVerifier } from '../lib/turnstile.js';
import type { GuestbookRepository } from '../repositories/guestbook.repository.js';

/** Cap the lists so a flood of entries can never make one response unbounded. */
const PUBLIC_LIST_LIMIT = 100;
const ADMIN_LIST_LIMIT = 200;

// Map database rows to the API shapes. Dates become ISO strings, and the public shape leaves out
// `status` (visitors only ever see approved entries, so it would add nothing).
const toPublic = (row: GuestbookEntry): GuestbookPublicEntry => ({
  id: row.id,
  name: row.name,
  message: row.message,
  createdAt: row.createdAt.toISOString(),
});
const toAdmin = (row: GuestbookEntry): GuestbookAdminEntry => ({
  ...toPublic(row),
  status: row.status,
});

/**
 * Guestbook business rules (spec §4 "Guestbook", §10 "Security and Abuse Control").
 * Dependencies are passed in, so tests can use a fake CAPTCHA and an in-memory database.
 */
export function createGuestbookService(deps: {
  repository: GuestbookRepository;
  turnstile: TurnstileVerifier;
}) {
  const { repository, turnstile } = deps;

  return {
    /** Public wall: approved entries only, newest first. */
    async listApproved(): Promise<GuestbookPublicEntry[]> {
      const rows = await repository.listByStatus('approved', PUBLIC_LIST_LIMIT);
      return rows.map(toPublic);
    },

    /**
     * Visitor submission. Order of checks matters:
     *  1. Honeypot filled -> it's a bot. Reply exactly like a success but save nothing, so the bot
     *     learns nothing about what gave it away. (Cheapest check first: no network call.)
     *  2. CAPTCHA must verify, or we reject with 400.
     *  3. Save as `pending`. Nothing is shown until Daniel approves it.
     */
    async submit(
      input: CreateGuestbookEntryInput,
      context: { ip?: string },
    ): Promise<CreateGuestbookEntryResponse> {
      if (input.website.trim() !== '') return { status: 'pending' };

      const human = await turnstile.verify(input.turnstileToken, context.ip);
      if (!human) {
        throw new AppError('CAPTCHA_FAILED', 'CAPTCHA verification failed. Please try again.', 400);
      }

      await repository.create({ name: input.name, message: input.message });
      return { status: 'pending' };
    },

    /** Moderation queue / review lists. */
    async listForAdmin(status: GuestbookStatus): Promise<GuestbookAdminEntry[]> {
      const rows = await repository.listByStatus(status, ADMIN_LIST_LIMIT);
      return rows.map(toAdmin);
    },

    /** Approve, reject (or move back to pending). 404 when the id doesn't exist. */
    async setStatus(id: string, status: GuestbookStatus): Promise<GuestbookAdminEntry> {
      const row = await repository.updateStatus(id, status);
      if (!row) throw new AppError('NOT_FOUND', 'Guestbook entry not found.', 404);
      return toAdmin(row);
    },
  };
}

export type GuestbookService = ReturnType<typeof createGuestbookService>;
