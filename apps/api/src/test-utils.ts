/**
 * Shared helpers for tests. Not part of the production build (excluded in tsconfig.build.json).
 */
import { fileURLToPath } from 'node:url';
import { PGlite } from '@electric-sql/pglite';
import { drizzle } from 'drizzle-orm/pglite';
import { migrate } from 'drizzle-orm/pglite/migrator';
import { vi } from 'vitest';
import { buildApp, type AppOptions } from './app.js';
import { loadEnv } from './config/env.js';
import type { Db } from './db/client.js';
import * as schema from './db/schema.js';
import type { TurnstileVerifier } from './lib/turnstile.js';

/**
 * A fresh in-memory Postgres (PGlite) with the REAL generated migrations applied, so tests run
 * against exactly the schema that production gets.
 */
export async function createTestDb(): Promise<{ db: Db; close: () => Promise<void> }> {
  const client = new PGlite();
  const db = drizzle(client, { schema });
  await migrate(db, {
    migrationsFolder: fileURLToPath(new URL('./db/migrations', import.meta.url)),
  });
  return { db, close: () => client.close() };
}

export interface TestAppOptions extends Omit<AppOptions, 'db' | 'turnstile'> {
  /** Extra environment variables (merged over `NODE_ENV=test`). */
  env?: NodeJS.ProcessEnv;
  /** Defaults to a fake that accepts every token. Its `vi.fn` lets tests assert on calls. */
  turnstile?: TurnstileVerifier;
}

/**
 * Build the app on its own in-memory database with a fake CAPTCHA. The database is closed when
 * the app is closed (`await app.close()` in `afterAll`).
 */
export async function buildTestApp(options: TestAppOptions = {}) {
  const { env, turnstile, ...appOptions } = options;
  const testDb = await createTestDb();
  const verifier: TurnstileVerifier = turnstile ?? { verify: vi.fn(async () => true) };

  const app = await buildApp(loadEnv({ NODE_ENV: 'test', ...env }), {
    ...appOptions,
    db: testDb.db,
    turnstile: verifier,
  });
  app.addHook('onClose', async () => testDb.close());

  return { app, db: testDb.db, turnstile: verifier };
}
