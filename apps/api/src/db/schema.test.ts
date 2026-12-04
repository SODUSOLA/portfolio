import { fileURLToPath } from 'node:url';
import { PGlite } from '@electric-sql/pglite';
import { eq, sql } from 'drizzle-orm';
import { drizzle, type PgliteDatabase } from 'drizzle-orm/pglite';
import { migrate } from 'drizzle-orm/pglite/migrator';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { ORDER_IDEA_TYPES, ORDER_STATUSES } from '@portfolio/shared';
import * as schema from './schema.js';
import { seedDevData } from './seed-data.js';

const { guestbookEntries, orders, posts, puzzleAttempts, puzzles } = schema;

/**
 * Integration tests for the database layer.
 *
 * They use PGlite: the real Postgres engine compiled to WASM, running in-process. No server or
 * Docker needed. We apply the REAL generated migration files (not the TypeScript schema directly),
 * so these tests prove the committed SQL actually produces the tables, defaults and constraints
 * the spec asks for.
 */
let client: PGlite;
let db: PgliteDatabase<typeof schema>;

beforeAll(async () => {
  client = new PGlite();
  db = drizzle(client, { schema });
  await migrate(db, {
    migrationsFolder: fileURLToPath(new URL('./migrations', import.meta.url)),
  });
});

afterAll(async () => {
  await client.close();
});

describe('guestbook_entries', () => {
  it('defaults: status "pending", a generated uuid and a timestamp', async () => {
    const [row] = await db
      .insert(guestbookEntries)
      .values({ name: 'Ada', message: 'Hello!' })
      .returning();

    expect(row?.status).toBe('pending');
    expect(row?.id).toMatch(/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/);
    expect(row?.createdAt).toBeInstanceOf(Date);
  });

  it('enforces the length limits (name 40, message 280) in the database itself', async () => {
    await expect(
      db.insert(guestbookEntries).values({ name: 'x'.repeat(41), message: 'ok' }),
    ).rejects.toThrow();
    await expect(
      db.insert(guestbookEntries).values({ name: 'ok', message: 'x'.repeat(281) }),
    ).rejects.toThrow();

    // ...and the exact limits are accepted.
    await expect(
      db.insert(guestbookEntries).values({ name: 'x'.repeat(40), message: 'x'.repeat(280) }),
    ).resolves.toBeDefined();
  });

  it('rejects a status that is not in the enum (bypassing TypeScript with raw SQL)', async () => {
    await expect(
      db.execute(
        sql`insert into guestbook_entries (name, message, status) values ('a', 'b', 'bogus')`,
      ),
    ).rejects.toThrow();
  });

  it('can move an entry through moderation (the update the admin endpoint will do)', async () => {
    const [created] = await db
      .insert(guestbookEntries)
      .values({ name: 'Rita', message: 'Hire him' })
      .returning();
    const [updated] = await db
      .update(guestbookEntries)
      .set({ status: 'approved' })
      .where(eq(guestbookEntries.id, created!.id))
      .returning();
    expect(updated?.status).toBe('approved');
  });
});

describe('posts', () => {
  const base = {
    title: 'A post',
    source: 'medium' as const,
    publishedAt: new Date('2026-01-01T00:00:00Z'),
  };

  it('url is unique, and onConflictDoUpdate gives us the upsert the Medium sync will use', async () => {
    const url = 'https://medium.com/@x/a-post';
    await db.insert(posts).values({ ...base, url });

    // A plain second insert violates the unique constraint...
    await expect(db.insert(posts).values({ ...base, url })).rejects.toThrow();

    // ...but an upsert updates the existing row instead.
    await db
      .insert(posts)
      .values({ ...base, url, title: 'Renamed' })
      .onConflictDoUpdate({ target: posts.url, set: { title: 'Renamed' } });

    const rows = await db.select().from(posts).where(eq(posts.url, url));
    expect(rows).toHaveLength(1);
    expect(rows[0]?.title).toBe('Renamed');
    expect(rows[0]?.fetchedAt).toBeInstanceOf(Date); // filled by the database default
  });

  it('source must be medium or linkedin', async () => {
    await expect(
      db.execute(
        sql`insert into posts (title, url, source, published_at) values ('t', 'https://e.x/1', 'twitter', now())`,
      ),
    ).rejects.toThrow();
  });
});

describe('orders (v1.1)', () => {
  const ingredients = {
    problem: 'Need an API for our invoices',
    productKind: 'new_product' as const,
    stack: ['typescript_node' as const, 'postgres' as const],
    timeline: '1_month' as const,
  };

  it('defaults status to "new", message is optional, and jsonb round-trips', async () => {
    const [row] = await db
      .insert(orders)
      .values({ name: 'Visitor', email: 'v@example.com', ideaType: 'api_backend', ingredients })
      .returning();

    expect(row?.status).toBe('new');
    expect(row?.message).toBeNull();
    expect(row?.ingredients).toEqual(ingredients);
  });

  it('enforces email (254) and message (1000) limits and the idea_type enum', async () => {
    const valid = { name: 'V', ideaType: 'other' as const, ingredients };
    await expect(
      db.insert(orders).values({ ...valid, email: `${'x'.repeat(250)}@e.co` }), // 256 chars
    ).rejects.toThrow();
    await expect(
      db.insert(orders).values({ ...valid, email: 'v@example.com', message: 'x'.repeat(1001) }),
    ).rejects.toThrow();
    await expect(
      db.execute(
        sql`insert into orders (name, email, idea_type, ingredients) values ('a', 'a@b.co', 'mobile_app', '{}')`,
      ),
    ).rejects.toThrow();
  });
});

describe('puzzles and puzzle_attempts (v1.1)', () => {
  const puzzle = {
    slug: 'the-missing-ledger',
    title: 'The Missing Ledger',
    story: 'Someone cooked the books...',
    seedSql: 'create table t (id integer);',
    solutionHash: 'abc123',
  };

  it('slug is unique', async () => {
    await db.insert(puzzles).values(puzzle);
    await expect(db.insert(puzzles).values(puzzle)).rejects.toThrow();
  });

  it('an attempt must reference a real puzzle (foreign key)', async () => {
    await expect(
      db.insert(puzzleAttempts).values({
        puzzleId: '00000000-0000-4000-8000-000000000000',
        nickname: 'ghost',
        solved: false,
        timeMs: 1000,
      }),
    ).rejects.toThrow();
  });

  it('deleting a puzzle cascades to its attempts', async () => {
    const [p] = await db
      .insert(puzzles)
      .values({ ...puzzle, slug: 'cascade-test' })
      .returning();
    await db
      .insert(puzzleAttempts)
      .values({ puzzleId: p!.id, nickname: 'sherlock', solved: true, timeMs: 4200 });

    await db.delete(puzzles).where(eq(puzzles.id, p!.id));

    const left = await db.select().from(puzzleAttempts).where(eq(puzzleAttempts.puzzleId, p!.id));
    expect(left).toHaveLength(0);
  });

  it('nickname is limited to 30 characters', async () => {
    const [p] = await db
      .insert(puzzles)
      .values({ ...puzzle, slug: 'nick-test' })
      .returning();
    await expect(
      db
        .insert(puzzleAttempts)
        .values({ puzzleId: p!.id, nickname: 'x'.repeat(31), solved: true, timeMs: 1 }),
    ).rejects.toThrow();
  });
});

describe('seedDevData', () => {
  it('inserts sample guestbook rows covering every status, and is idempotent', async () => {
    // Other tests above already inserted guestbook rows, so start from an empty table.
    await db.delete(guestbookEntries);

    const first = await seedDevData(db);
    expect(first.guestbookEntries).toBeGreaterThan(0);

    const statuses = new Set(
      (await db.select({ status: guestbookEntries.status }).from(guestbookEntries)).map(
        (r) => r.status,
      ),
    );
    expect(statuses).toEqual(new Set(['pending', 'approved', 'rejected']));

    const before = (await db.select().from(guestbookEntries)).length;
    const second = await seedDevData(db);
    expect(second.guestbookEntries).toBe(0);
    expect((await db.select().from(guestbookEntries)).length).toBe(before);
  });
});

describe('schema constants', () => {
  it('exports the enum value lists in the order the spec gives them', () => {
    expect(schema.GUESTBOOK_STATUSES).toEqual(['pending', 'approved', 'rejected']);
    expect(schema.POST_SOURCES).toEqual(['medium', 'linkedin']);
    expect(schema.IDEA_TYPES).toEqual(['web_app', 'api_backend', 'data_ml', 'other']);
    expect(schema.ORDER_STATUSES).toEqual(['new', 'replied', 'closed']);
  });

  it('keeps the order enums identical to the shared lists the API validates with', () => {
    expect(schema.ORDER_STATUSES).toEqual([...ORDER_STATUSES]);
    expect(schema.IDEA_TYPES).toEqual([...ORDER_IDEA_TYPES]);
  });
});
