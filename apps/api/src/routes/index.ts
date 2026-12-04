import type { FastifyPluginAsync } from 'fastify';
import type { ContentService } from '../services/content.service.js';
import type { GuestbookService } from '../services/guestbook.service.js';
import type { OrdersService } from '../services/orders.service.js';
import type { PostsService } from '../services/posts.service.js';
import { adminRoutes } from './admin.js';
import { contentRoutes } from './content.js';
import { guestbookRoutes } from './guestbook.js';
import { healthRoutes } from './health.js';
import { ordersRoutes } from './orders.js';
import { postsRoutes } from './posts.js';

/** Services the routes depend on. Passed in (not imported) so tests can swap them. */
export interface RouteDeps {
  content: ContentService;
  guestbook: GuestbookService;
  orders: OrdersService;
  posts: PostsService;
  /** Undefined means the admin endpoints reject every request (fail closed). */
  adminKey: string | undefined;
}

/** Registers every route. */
export const routes: FastifyPluginAsync<RouteDeps> = async (app, deps) => {
  await app.register(healthRoutes); // GET /health (unversioned on purpose)

  await app.register(
    async (v1) => {
      await v1.register(contentRoutes, { content: deps.content });
      await v1.register(postsRoutes, { posts: deps.posts });
      await v1.register(guestbookRoutes, { guestbook: deps.guestbook });
      await v1.register(ordersRoutes, { orders: deps.orders });
      await v1.register(adminRoutes, {
        prefix: '/admin',
        guestbook: deps.guestbook,
        orders: deps.orders,
        adminKey: deps.adminKey,
      });
    },
    { prefix: '/v1' },
  );
};
