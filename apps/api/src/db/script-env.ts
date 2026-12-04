/** Small helpers shared by the `db:*` scripts (migrate, seed). */

/** Load apps/api/.env if it exists (Node 22 built-in). A missing file is fine. */
export function loadEnvFileIfPresent() {
  try {
    process.loadEnvFile();
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code !== 'ENOENT') throw error;
  }
}

/** The scripts need a database; unlike the API server (for now), they cannot run without one. */
export function requireDatabaseUrl(): string {
  const url = process.env.DATABASE_URL;
  if (!url) {
    throw new Error(
      'DATABASE_URL is not set. Copy apps/api/.env.example to apps/api/.env and fill it in.',
    );
  }
  return url;
}
