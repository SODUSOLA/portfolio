import type { FastifyPluginAsync } from 'fastify';
import type { PostsService } from '../services/posts.service.js';

/** `GET /v1/posts`: Medium articles + hand-kept LinkedIn, X and Reddit links, newest first. */
export const postsRoutes: FastifyPluginAsync<{ posts: PostsService }> = async (app, opts) => {
  app.get('/posts', async (_request, reply) => {
    const posts = await opts.posts.list();
    // The service already caches Medium for an hour; 5 minutes here just lets browsers and a CDN
    // absorb repeat visits. New articles appear within roughly an hour plus this.
    reply.header('cache-control', 'public, max-age=300');
    return posts;
  });
};
