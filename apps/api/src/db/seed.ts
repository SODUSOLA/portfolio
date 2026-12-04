import { createDb } from './client.js';
import { seedDevData } from './seed-data.js';
import { loadEnvFileIfPresent, requireDatabaseUrl } from './script-env.js';

/**
 * Seed the database with development sample data.
 *   pnpm --filter @portfolio/api db:seed
 *
 * Refuses to run in production: fake guestbook entries must never reach the live site.
 */
async function main() {
  loadEnvFileIfPresent();

  if (process.env.NODE_ENV === 'production') {
    throw new Error('Refusing to seed: NODE_ENV is "production".');
  }

  const { db, close } = createDb(requireDatabaseUrl());
  try {
    const inserted = await seedDevData(db);
    console.log(
      inserted.guestbookEntries > 0
        ? `Seeded ${inserted.guestbookEntries} guestbook entries.`
        : 'Guestbook already has data, nothing to seed.',
    );
  } finally {
    await close();
  }
}

main().catch((error) => {
  console.error(error instanceof Error ? error.message : error);
  process.exit(1);
});
