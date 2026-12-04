import type { FastifyPluginAsync } from 'fastify';
import { createOrderSchema } from '@portfolio/shared';
import type { OrdersService } from '../services/orders.service.js';

/** Amendment 3 §G: 3 orders per hour per IP (on top of the global limit). */
export const ORDERS_POST_RATE_LIMIT = { max: 3, timeWindow: '1 hour' } as const;

/**
 * Public order endpoint. Thin: validate, call the service, shape the HTTP response. The body is
 * already capped by the app-wide `bodyLimit` (16 KB).
 */
export const ordersRoutes: FastifyPluginAsync<{ orders: OrdersService }> = async (app, opts) => {
  const { orders } = opts;

  app.post('/orders', { config: { rateLimit: ORDERS_POST_RATE_LIMIT } }, async (request, reply) => {
    // A ZodError here becomes a 400 VALIDATION_ERROR via the shared error handler.
    const input = createOrderSchema.parse(request.body);
    const result = await orders.submit(input, { ip: request.ip });
    return reply.status(201).send(result);
  });
};
