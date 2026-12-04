import type { FastifyPluginAsync } from 'fastify';
import { createGuestbookEntrySchema } from '@portfolio/shared';
import type { GuestbookService } from '../services/guestbook.service.js';

/** Spec §10: guestbook submissions are limited to 5 per hour per IP (on top of the global limit). */
export const GUESTBOOK_POST_RATE_LIMIT = { max: 5, timeWindow: '1 hour' } as const;

/** Public guestbook endpoints. Thin: validate, call the service, shape the HTTP response. */
export const guestbookRoutes: FastifyPluginAsync<{ guestbook: GuestbookService }> = async (
  app,
  opts,
) => {
  const { guestbook } = opts;

  app.get('/guestbook', async (_request, reply) => {
    const entries = await guestbook.listApproved();
    // Short cache: approvals show up within ~30s, and a busy day doesn't hammer the database.
    reply.header('cache-control', 'public, max-age=30');
    return entries;
  });

  app.post(
    '/guestbook',
    { config: { rateLimit: GUESTBOOK_POST_RATE_LIMIT } },
    async (request, reply) => {
      // A ZodError here becomes a 400 VALIDATION_ERROR via the shared error handler.
      const input = createGuestbookEntrySchema.parse(request.body);
      const result = await guestbook.submit(input, { ip: request.ip });
      return reply.status(201).send(result);
    },
  );
};
