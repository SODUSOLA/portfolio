import { count } from 'drizzle-orm';
import type { Db } from './client.js';
import { guestbookEntries, type NewGuestbookEntry } from './schema.js';

/**
 * Sample guestbook rows for local development, so the admin and public lists have something to
 * show. The mix covers every status. These are clearly fictional.
 */
const sampleGuestbookEntries: NewGuestbookEntry[] = [
  {
    name: 'Ada',
    message: 'Love how you laid this out. Easy to find everything!',
    status: 'approved',
  },
  { name: 'Tunde', message: 'Clean work. The canvas view is a great idea.', status: 'approved' },
  {
    name: 'Recruiter Rita',
    message: 'Would love to chat about a backend role. Great portfolio!',
    status: 'pending',
  },
  {
    name: 'Spammy McSpamface',
    message: 'Buy cheap watches at example.invalid',
    status: 'rejected',
  },
];

/**
 * Insert dev data, but only into empty tables, so running the seed twice never duplicates rows.
 * Returns how many guestbook rows were inserted.
 *
 * It takes `db` as a parameter (instead of creating its own connection) so tests can run it
 * against an in-memory database.
 */
export async function seedDevData(db: Db): Promise<{ guestbookEntries: number }> {
  // `count()` is Drizzle's helper for SQL `count(*)`. It comes back as [{ count: number }].
  const [existing] = await db.select({ count: count() }).from(guestbookEntries);
  if ((existing?.count ?? 0) > 0) return { guestbookEntries: 0 };

  await db.insert(guestbookEntries).values(sampleGuestbookEntries);
  return { guestbookEntries: sampleGuestbookEntries.length };
}
