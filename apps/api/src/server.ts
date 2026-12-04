import { buildApp } from './app.js';
import { loadEnv } from './config/env.js';

// Load apps/api/.env if it exists (Node 22 built-in; no dotenv dependency).
// In production the platform injects real env vars, so a missing file is normal.
try {
  process.loadEnvFile();
} catch (error) {
  if ((error as NodeJS.ErrnoException).code !== 'ENOENT') throw error;
}

async function main() {
  const env = loadEnv();
  const app = await buildApp(env, {
    logger: { level: env.NODE_ENV === 'production' ? 'info' : 'debug' },
  });

  // Graceful shutdown so in-flight requests finish when the host redeploys/restarts us.
  for (const signal of ['SIGINT', 'SIGTERM'] as const) {
    process.once(signal, () => {
      app.log.info({ signal }, 'Shutting down');
      app.close().then(
        () => process.exit(0),
        () => process.exit(1),
      );
    });
  }

  await app.listen({ host: env.HOST, port: env.PORT });
}

main().catch((error) => {
  console.error(error instanceof Error ? error.message : error);
  process.exit(1);
});
