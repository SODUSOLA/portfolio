import type { FastifyPluginAsync } from 'fastify';
import { healthResponseSchema } from '@portfolio/shared';

/**
 * Routes stay thin (spec §6): no business logic, just HTTP in -> service call -> HTTP out.
 * `/health` has nothing to delegate to, so it simply answers.
 */
export const healthRoutes: FastifyPluginAsync = async (app) => {
  app.get(
    '/health',
    // Uptime pings / platform health checks must never be throttled by the global limiter.
    { config: { rateLimit: false } },
    async () =>
      // Parsing our own response against the shared schema keeps the contract honest.
      healthResponseSchema.parse({ status: 'ok', uptimeSeconds: Math.round(process.uptime()) }),
  );
};
