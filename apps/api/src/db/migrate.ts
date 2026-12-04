import { fileURLToPath } from 'node:url';
import { migrate } from 'drizzle-orm/node-postgres/migrator';
import { createDb } from './client.js';
import { loadEnvFileIfPresent, requireDatabaseUrl } from './script-env.js';

/**
 * Apply all pending SQL migrations from `src/db/migrations/` to the database in DATABASE_URL.
 *   pnpm --filter @portfolio/api db:migrate
 *
 * Drizzle records applied migrations in a `__drizzle_migrations` table, so running this twice is
 * safe: already-applied migrations are skipped. Run it on deploy, BEFORE starting the new API
 * version (step 10).
 */
async function main() {
  loadEnvFileIfPresent();
  const { db, close } = createDb(requireDatabaseUrl());

  try {
    const migrationsFolder = fileURLToPath(new URL('./migrations', import.meta.url));
    // `db` here is typed as the generic `Db`; the migrator needs the node-postgres flavour of it.
    await migrate(db as Parameters<typeof migrate>[0], { migrationsFolder });
    console.log('Migrations applied.');
  } finally {
    await close(); // otherwise the open pool keeps the process alive forever
  }
}

main().catch((error) => {
  console.error(error instanceof Error ? error.message : error);
  process.exit(1);
});
