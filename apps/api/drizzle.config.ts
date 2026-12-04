import { defineConfig } from 'drizzle-kit';

// drizzle-kit does not read .env by itself. Load apps/api/.env if present (Node 22 built-in).
try {
  process.loadEnvFile();
} catch (error) {
  if ((error as NodeJS.ErrnoException).code !== 'ENOENT') throw error;
}

/**
 * Config for the `drizzle-kit` CLI (generate / studio).
 *   pnpm --filter @portfolio/api db:generate   -> write a new SQL migration from schema.ts changes
 *   pnpm --filter @portfolio/api db:studio     -> browse the database in a web UI
 * `generate` only compares schema.ts with earlier migrations, so it needs no database connection.
 * Applying migrations is done by `src/db/migrate.ts` (`pnpm db:migrate`), not by the CLI.
 */
export default defineConfig({
  dialect: 'postgresql',
  schema: './src/db/schema.ts',
  out: './src/db/migrations',
  dbCredentials: { url: process.env.DATABASE_URL ?? '' },
});
