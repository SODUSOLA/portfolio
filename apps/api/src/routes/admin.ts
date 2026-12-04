import type { FastifyPluginAsync } from 'fastify';
import {
  adminGuestbookQuerySchema,
  adminGuestbookUpdateSchema,
  adminOrderUpdateSchema,
  adminOrdersQuerySchema,
  idParamSchema,
} from '@portfolio/shared';
import { requireAdminKey } from '../lib/admin-auth.js';
import type { GuestbookService } from '../services/guestbook.service.js';
import type { OrdersService } from '../services/orders.service.js';

/**
 * Stricter than the global 100/min: only Daniel uses these, so 30/min per IP leaves plenty of room
 * for him while making it impractical to brute-force the admin key.
 */
const ADMIN_RATE_LIMIT = { max: 30, timeWindow: '1 minute' } as const;

/**
 * Admin endpoints (spec §9), mounted under `/v1/admin`. Every route here is guarded by the
 * `x-admin-key` header: guestbook moderation and the kitchen orders list (Amendment 3 §G).
 */
export const adminRoutes: FastifyPluginAsync<{
  guestbook: GuestbookService;
  orders: OrdersService;
  adminKey: string | undefined;
}> = async (app, opts) => {
  const { guestbook, orders, adminKey } = opts;

  // Runs before every handler in this plugin. A rejected key never reaches the service.
  app.addHook('preHandler', requireAdminKey(adminKey));

  // Moderation data must never be cached by browsers or proxies.
  app.addHook('onSend', async (_request, reply) => {
    reply.header('cache-control', 'no-store');
  });

  app.get('/guestbook', { config: { rateLimit: ADMIN_RATE_LIMIT } }, async (request) => {
    const { status } = adminGuestbookQuerySchema.parse(request.query);
    return guestbook.listForAdmin(status);
  });

  app.patch('/guestbook/:id', { config: { rateLimit: ADMIN_RATE_LIMIT } }, async (request) => {
    const { id } = idParamSchema.parse(request.params);
    const { status } = adminGuestbookUpdateSchema.parse(request.body);
    return guestbook.setStatus(id, status);
  });

  // Kitchen orders: GET /v1/admin/orders?status=new, PATCH /v1/admin/orders/:id { status }
  app.get('/orders', { config: { rateLimit: ADMIN_RATE_LIMIT } }, async (request) => {
    const { status } = adminOrdersQuerySchema.parse(request.query);
    return orders.listForAdmin(status);
  });

  app.patch('/orders/:id', { config: { rateLimit: ADMIN_RATE_LIMIT } }, async (request) => {
    const { id } = idParamSchema.parse(request.params);
    const { status } = adminOrderUpdateSchema.parse(request.body);
    return orders.setStatus(id, status);
  });
};
