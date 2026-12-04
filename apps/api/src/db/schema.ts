/**
 * Database schema (spec §7), written with Drizzle's Postgres helpers.
 *
 * HOW TO READ THIS FILE (Drizzle crash course)
 * --------------------------------------------
 * - `pgTable('name', { ...columns }, (table) => [...indexes])` declares one table. The string is
 *   the real SQL name (snake_case); the object key is the TypeScript name (camelCase). Drizzle maps
 *   between them, so in code you write `entry.createdAt` and in SQL it is `created_at`.
 * - Each column helper (`uuid`, `varchar`, `timestamp`, ...) takes the SQL column name, then you
 *   chain modifiers: `.notNull()`, `.default(...)`, `.unique()`, `.references(...)`.
 * - `pgEnum` creates a real Postgres ENUM type. The database itself then rejects invalid values,
 *   not just our TypeScript.
 * - This file is the single source of truth. `pnpm db:generate` diffs it against the previous
 *   migration and writes the SQL needed to catch up into `src/db/migrations/`. Never hand-edit a
 *   migration that has already been applied anywhere; change this file and generate a new one.
 * - Types come for free: `typeof table.$inferSelect` is a row as read, `$inferInsert` is what you
 *   pass to `insert()` (columns with defaults become optional).
 *
 * v1 uses `guestbook_entries` and `posts`. `orders`, `puzzles` and `puzzle_attempts` are v1.1 but
 * are defined now so the schema never needs reworking (spec §3).
 */
import type { OrderIngredients } from '@portfolio/shared';
import {
  boolean,
  index,
  integer,
  jsonb,
  pgEnum,
  pgTable,
  text,
  timestamp,
  uuid,
  varchar,
} from 'drizzle-orm/pg-core';

// ---------------------------------------------------------------------------------------------
// Enums
//
// The allowed values are exported as `as const` arrays so other code (e.g. the shared Zod schemas
// added in later steps) can reuse the exact same list instead of repeating strings.
// ---------------------------------------------------------------------------------------------

export const GUESTBOOK_STATUSES = ['pending', 'approved', 'rejected'] as const;
export const guestbookStatus = pgEnum('guestbook_status', GUESTBOOK_STATUSES);

export const POST_SOURCES = ['medium', 'linkedin'] as const;
export const postSource = pgEnum('post_source', POST_SOURCES);

export const IDEA_TYPES = ['web_app', 'api_backend', 'data_ml', 'other'] as const;
export const ideaType = pgEnum('idea_type', IDEA_TYPES);

export const ORDER_STATUSES = ['new', 'replied', 'closed'] as const;
export const orderStatus = pgEnum('order_status', ORDER_STATUSES);

// ---------------------------------------------------------------------------------------------
// Reusable column
// ---------------------------------------------------------------------------------------------

/**
 * `timestamptz` ("timestamp with time zone"). Postgres stores an absolute instant (UTC) and
 * converts on display, so it is the safe default for "when did this happen".
 * `{ withTimezone: true }` is what makes Drizzle emit `timestamptz` instead of plain `timestamp`.
 * `.defaultNow()` makes the DATABASE fill it in (`DEFAULT now()`), so inserts don't need to.
 */
const createdAt = () => timestamp('created_at', { withTimezone: true }).notNull().defaultNow();

// ---------------------------------------------------------------------------------------------
// guestbook_entries (v1)
// ---------------------------------------------------------------------------------------------

export const guestbookEntries = pgTable(
  'guestbook_entries',
  {
    // `gen_random_uuid()` runs inside Postgres, so ids exist even for rows inserted by raw SQL.
    id: uuid('id').primaryKey().defaultRandom(),
    // varchar(n) makes Postgres enforce the length limits from the spec, as a second line of
    // defence behind the Zod validation in the API.
    name: varchar('name', { length: 40 }).notNull(),
    message: varchar('message', { length: 280 }).notNull(),
    // New entries are `pending` until Daniel approves them (spec §4 "Guestbook").
    status: guestbookStatus('status').notNull().default('pending'),
    createdAt: createdAt(),
  },
  // The public list is "approved entries, newest first", and the admin list is "pending, newest
  // first". One composite index on (status, created_at) serves both queries.
  (table) => [index('guestbook_status_created_at_idx').on(table.status, table.createdAt)],
);

// ---------------------------------------------------------------------------------------------
// posts (v1): cache of the Medium RSS feed
// ---------------------------------------------------------------------------------------------

export const posts = pgTable(
  'posts',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    title: text('title').notNull(),
    // `unique()` creates a unique constraint. The Medium sync (step 5) uses it for upserts:
    // "insert, and if this url already exists, update instead" (`onConflictDoUpdate`).
    url: text('url').notNull().unique(),
    source: postSource('source').notNull(),
    publishedAt: timestamp('published_at', { withTimezone: true }).notNull(),
    // When we last pulled this row from the feed; the cache TTL (~1h) is measured from this.
    fetchedAt: timestamp('fetched_at', { withTimezone: true }).notNull().defaultNow(),
  },
  // `/v1/posts` lists newest first.
  (table) => [index('posts_published_at_idx').on(table.publishedAt)],
);

// ---------------------------------------------------------------------------------------------
// orders (v1.1): kitchen order tickets
// ---------------------------------------------------------------------------------------------

// The shape stored in `orders.ingredients` is `OrderIngredients` from @portfolio/shared (problem,
// product kind, stack[], timeline), so the API's validation and this column can never disagree.

export const orders = pgTable(
  'orders',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    name: varchar('name', { length: 80 }).notNull(),
    email: varchar('email', { length: 254 }).notNull(), // 254 = max length of a valid email address
    ideaType: ideaType('idea_type').notNull(),
    // `jsonb` stores structured data. `.$type<...>()` is TypeScript-only: it tells Drizzle what
    // shape to give you when you read the column. It does not validate anything at runtime
    // (the API validates with Zod before inserting).
    ingredients: jsonb('ingredients').$type<OrderIngredients>().notNull(),
    message: varchar('message', { length: 1000 }), // optional: no .notNull() means NULL is allowed
    status: orderStatus('status').notNull().default('new'),
    createdAt: createdAt(),
  },
  (table) => [index('orders_status_created_at_idx').on(table.status, table.createdAt)],
);

// ---------------------------------------------------------------------------------------------
// puzzles + puzzle_attempts (v1.1): SQL Detective
// ---------------------------------------------------------------------------------------------

export const puzzles = pgTable('puzzles', {
  id: uuid('id').primaryKey().defaultRandom(),
  slug: varchar('slug', { length: 80 }).notNull().unique(), // used in URLs: /v1/puzzles/:slug
  title: text('title').notNull(),
  story: text('story').notNull(),
  seedSql: text('seed_sql').notNull(), // builds the dataset inside sql.js in the browser
  solutionHash: text('solution_hash').notNull(), // hash of the expected result set (never sent to clients)
});

export const puzzleAttempts = pgTable(
  'puzzle_attempts',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    // Foreign key: an attempt must point at a real puzzle (Postgres enforces it).
    // `onDelete: 'cascade'` means deleting a puzzle also deletes its attempts, so we never leave
    // orphaned rows. (Choice made here; the spec didn't say.)
    puzzleId: uuid('puzzle_id')
      .notNull()
      .references(() => puzzles.id, { onDelete: 'cascade' }),
    nickname: varchar('nickname', { length: 30 }).notNull(),
    solved: boolean('solved').notNull(),
    timeMs: integer('time_ms').notNull(),
    createdAt: createdAt(),
  },
  // Postgres does NOT automatically index foreign keys. Without this, "all attempts for puzzle X"
  // (the leaderboard) would scan the whole table.
  (table) => [index('puzzle_attempts_puzzle_id_idx').on(table.puzzleId)],
);

// ---------------------------------------------------------------------------------------------
// Row types, inferred straight from the tables above
// ---------------------------------------------------------------------------------------------

export type GuestbookEntry = typeof guestbookEntries.$inferSelect;
export type NewGuestbookEntry = typeof guestbookEntries.$inferInsert;
export type PostRow = typeof posts.$inferSelect;
export type NewPostRow = typeof posts.$inferInsert;
export type Order = typeof orders.$inferSelect;
export type NewOrder = typeof orders.$inferInsert;
export type Puzzle = typeof puzzles.$inferSelect;
export type NewPuzzle = typeof puzzles.$inferInsert;
export type PuzzleAttempt = typeof puzzleAttempts.$inferSelect;
export type NewPuzzleAttempt = typeof puzzleAttempts.$inferInsert;
