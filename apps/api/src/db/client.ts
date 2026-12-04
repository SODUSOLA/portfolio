import { drizzle } from 'drizzle-orm/node-postgres';
import type { PgDatabase, PgQueryResultHKT } from 'drizzle-orm/pg-core';
import { Pool } from 'pg';
import * as schema from './schema.js';

/**
 * The type repositories accept. It is the generic Postgres database type rather than the
 * node-postgres-specific one, so the same repository code runs against the real pool in
 * production and against an in-process PGlite database in tests.
 */
export type Db = PgDatabase<PgQueryResultHKT, typeof schema>;

export interface DbConnection {
  db: Db;
  /** Close all pooled connections. Call on shutdown (and at the end of scripts, or they hang). */
  close: () => Promise<void>;
}

/**
 * Open a connection pool to Postgres and wrap it with Drizzle.
 *
 * Use Neon's POOLED connection string (the host contains `-pooler`). This API is a long-running
 * server, so it keeps a small `pg` Pool of its own; Neon's pooler then multiplexes those onto a
 * few real Postgres connections, which keeps us inside the free tier's connection limit.
 */
export function createDb(databaseUrl: string): DbConnection {
  const pool = new Pool({
    connectionString: databaseUrl,
    // Small on purpose: this is a low-traffic portfolio, and Neon's free tier caps connections.
    max: 5,
    idleTimeoutMillis: 30_000,
    // Fail fast instead of hanging a request when the database is unreachable (or Neon is waking).
    connectionTimeoutMillis: 10_000,
  });

  // An idle pooled client can emit 'error' (e.g. the server restarted). With no listener, Node
  // treats an unhandled 'error' event as fatal and crashes the whole API. Log it instead; `pg`
  // discards the broken client and opens a new one on the next query.
  pool.on('error', (error) => {
    console.error('Unexpected error on idle Postgres client:', error.message);
  });

  // Passing `schema` enables Drizzle's relational query API (`db.query.guestbookEntries...`)
  // and gives full typing for every table.
  const db = drizzle(pool, { schema });

  return { db, close: () => pool.end() };
}
