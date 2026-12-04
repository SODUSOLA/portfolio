import { desc, eq } from 'drizzle-orm';
import type { GuestbookStatus } from '@portfolio/shared';
import type { Db } from '../db/client.js';
import { guestbookEntries, type GuestbookEntry } from '../db/schema.js';

/**
 * Repository = the only place that talks to the database for guestbook data. It returns plain
 * rows and contains no business rules (those live in the service).
 *
 * Drizzle cheat sheet for this file:
 *   db.select().from(table).where(cond).orderBy(...).limit(n)   -> SELECT ... FROM ... WHERE ...
 *   db.insert(table).values({...}).returning()                  -> INSERT ... RETURNING *
 *   db.update(table).set({...}).where(cond).returning()         -> UPDATE ... RETURNING *
 * Every query is parameterised, so visitor text can never become SQL (no injection).
 */
export function createGuestbookRepository(db: Db) {
  return {
    /** Entries with one status, newest first. Served by the (status, created_at) index. */
    async listByStatus(status: GuestbookStatus, limit: number): Promise<GuestbookEntry[]> {
      return (
        db
          .select()
          .from(guestbookEntries)
          .where(eq(guestbookEntries.status, status))
          // `id` is a tiebreaker so two entries created in the same instant keep a stable order.
          .orderBy(desc(guestbookEntries.createdAt), desc(guestbookEntries.id))
          .limit(limit)
      );
    },

    /** New entries always start as `pending` (the column default), never chosen by the caller. */
    async create(input: { name: string; message: string }): Promise<GuestbookEntry> {
      const [row] = await db.insert(guestbookEntries).values(input).returning();
      if (!row) throw new Error('Insert returned no row');
      return row;
    },

    /** Returns the updated row, or `undefined` when no entry has that id. */
    async updateStatus(id: string, status: GuestbookStatus): Promise<GuestbookEntry | undefined> {
      const [row] = await db
        .update(guestbookEntries)
        .set({ status })
        .where(eq(guestbookEntries.id, id))
        .returning();
      return row;
    },
  };
}

export type GuestbookRepository = ReturnType<typeof createGuestbookRepository>;
