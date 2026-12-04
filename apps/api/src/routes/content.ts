import type { FastifyPluginAsync, FastifyRequest } from 'fastify';
import { trackQuerySchema, type Track } from '@portfolio/shared';
import type { ContentService } from '../services/content.service.js';

/**
 * Read `?track=backend|data` from the query string. A bad value throws a ZodError, which the
 * shared error handler turns into a 400 `VALIDATION_ERROR` (Zod validation on every input).
 */
function trackFrom(request: FastifyRequest): Track | undefined {
  return trackQuerySchema.parse(request.query).track;
}

/**
 * Read-only content endpoints (spec §9 + Amendment 1). Thin on purpose: each handler just asks
 * the service. (`GET /v1/posts` lives in `posts.ts`: it also needs the database and Medium.)
 */
export const contentRoutes: FastifyPluginAsync<{ content: ContentService }> = async (app, opts) => {
  const { content } = opts;

  // Content changes only on deploy, so let browsers and the web app's ISR cache it briefly.
  // (Responses vary by `?track=`, but that is part of the URL, so each variant caches separately.)
  app.addHook('onSend', async (_request, reply) => {
    if (reply.statusCode < 400) reply.header('cache-control', 'public, max-age=300');
  });

  app.get('/profile', async () => content.getProfile()); // not track-filtered: carries both resumes/taglines
  app.get('/projects', async (request) => content.getProjects(trackFrom(request)));
  app.get('/experience', async (request) => content.getExperience(trackFrom(request)));
  app.get('/skills', async (request) => content.getSkills(trackFrom(request)));
  app.get('/achievements', async (request) => content.getAchievements(trackFrom(request)));
  app.get('/certifications', async (request) => content.getCertifications(trackFrom(request)));
  app.get('/changelog', async (request) => content.getChangelog(trackFrom(request))); // newest first
  app.get('/followalongs', async (request) => content.getFollowAlongs(trackFrom(request)));
};
