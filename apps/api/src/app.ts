import Fastify, { type FastifyServerOptions } from 'fastify';
import helmet from '@fastify/helmet';
import cors from '@fastify/cors';
import rateLimit from '@fastify/rate-limit';
import type { Content } from '@portfolio/shared';
import type { Env } from './config/env.js';
import { createDb, type Db } from './db/client.js';
import { addressFromHeader } from './lib/client-ip.js';
import { createResendEmailSender, type EmailSender } from './lib/email.js';
import { AppError, errorHandler, notFoundHandler } from './lib/errors.js';
import {
  createDisabledTurnstileVerifier,
  createTurnstileVerifier,
  type TurnstileVerifier,
} from './lib/turnstile.js';
import { createMediumFeedClient, type MediumFeedClient } from './lib/medium.js';
import { loadContent } from './repositories/content.repository.js';
import { createGuestbookRepository } from './repositories/guestbook.repository.js';
import { createOrdersRepository } from './repositories/orders.repository.js';
import { createPostsRepository } from './repositories/posts.repository.js';
import { routes } from './routes/index.js';
import { createContentService } from './services/content.service.js';
import { createGuestbookService } from './services/guestbook.service.js';
import { createOrdersService } from './services/orders.service.js';
import { createPostsService } from './services/posts.service.js';

/** Things tests (or other callers) can swap out. Production passes none of them. */
export interface AppOptions {
  logger?: FastifyServerOptions['logger'];
  /** Inject content instead of loading the JSON files. */
  content?: Content;
  /** Inject a database (e.g. in-memory PGlite). The caller then owns closing it. */
  db?: Db;
  /** Inject a CAPTCHA verifier (e.g. a fake). */
  turnstile?: TurnstileVerifier;
  /** Inject an email sender (e.g. a fake). Otherwise Resend is used when `RESEND_API_KEY` is set. */
  emails?: EmailSender;
  /** Inject a Medium feed client (e.g. a fake). Otherwise one is built from `MEDIUM_USERNAME`. */
  medium?: MediumFeedClient;
  /** Inject a clock so tests can move past the posts cache TTL. */
  now?: () => Date;
}

/**
 * Which hops to believe when working out a visitor's address. Each proxy appends the address it
 * heard from to `X-Forwarded-For`, so with N proxies in front, the visitor is the Nth entry from
 * the end; whatever a visitor wrote there themselves sits further left and is never used.
 * Fastify ignores a bare number here, hence the function. Only safe while the API can be reached
 * through those proxies alone.
 */
const trustHops = (proxies: number) =>
  proxies > 0 ? (_address: string, hop: number) => hop < proxies : false;

/**
 * App factory: builds a fully configured Fastify instance WITHOUT starting a server.
 * `server.ts` calls `.listen()`; tests call `.inject()` instead, so no real port is needed.
 */
export async function buildApp(env: Env, options: AppOptions = {}) {
  const app = Fastify({
    logger: options.logger ?? false,
    trustProxy: trustHops(env.TRUST_PROXY),
    // Every JSON body here is a few hundred bytes. Capping at 16 KB (default is 1 MB) means a
    // junk payload is rejected before it is parsed.
    bodyLimit: 16 * 1024,
  });

  // Where the host's edge names the visitor in a header, use that as `request.ip`, so the rate
  // limits and the CAPTCHA check both see the visitor. Registered first, so it runs before them.
  const ipHeader = env.CLIENT_IP_HEADER;
  if (ipHeader) {
    app.addHook('onRequest', async (request) => {
      const ip = addressFromHeader(request.headers, ipHeader);
      if (ip) Object.defineProperty(request, 'ip', { value: ip, configurable: true });
    });
  }

  // Security headers (spec §10).
  await app.register(helmet);

  // CORS allow-list: exactly one browser origin (spec §10).
  await app.register(cors, {
    // An array is an allow-list: other origins get no CORS header at all (a bare string would
    // echo the configured origin back to everyone and rely on the browser to block the rest).
    origin: [env.WEB_ORIGIN],
    methods: ['GET', 'POST', 'PATCH', 'OPTIONS'],
    allowedHeaders: ['content-type', 'x-admin-key'],
  });

  // Global per-IP limit: 100 requests / minute (spec §10). Stricter per-route limits
  // (guestbook 5/h, orders 3/h) are set on the routes themselves via `config.rateLimit`.
  // Note: counters live in this process's memory, which is right for a single instance. If the
  // API is ever scaled to several instances, back the limiter with Redis.
  await app.register(rateLimit, {
    global: true,
    max: 100,
    timeWindow: '1 minute',
    errorResponseBuilder: (_request, context) =>
      new AppError('RATE_LIMITED', `Too many requests. Try again in ${context.after}.`, 429),
  });

  app.setErrorHandler(errorHandler);
  // Fastify skips global hooks for unmatched routes, so attach the limiter explicitly;
  // otherwise bots probing random URLs would never be throttled.
  app.setNotFoundHandler({ preHandler: app.rateLimit() }, notFoundHandler);

  // --- Dependencies -----------------------------------------------------------------------

  // Validate static content once, at startup. Throws (and the server never boots) if invalid.
  const content = createContentService(options.content ?? loadContent());

  // Database: use the injected one, or open a pool from DATABASE_URL. If we opened it, we close
  // it when the app closes (graceful shutdown).
  let db = options.db;
  if (!db) {
    if (!env.DATABASE_URL) {
      throw new Error('DATABASE_URL is not set. The API needs a database (see .env.example).');
    }
    const connection = createDb(env.DATABASE_URL);
    db = connection.db;
    app.addHook('onClose', async () => connection.close());
  }

  const turnstile =
    options.turnstile ??
    (env.TURNSTILE_SECRET
      ? createTurnstileVerifier({ secret: env.TURNSTILE_SECRET })
      : createDisabledTurnstileVerifier(app.log));

  if (!env.ADMIN_KEY) {
    app.log.warn('ADMIN_KEY is not set: all /v1/admin endpoints will reject every request.');
  }

  const guestbook = createGuestbookService({
    repository: createGuestbookRepository(db),
    turnstile,
  });

  // Order emails need a sender (Resend, or an injected fake) AND somewhere to send the
  // notifications. Without both, orders are still saved, just not emailed.
  const emailSender =
    options.emails ??
    (env.RESEND_API_KEY ? createResendEmailSender({ apiKey: env.RESEND_API_KEY }) : undefined);
  const mail =
    emailSender && env.ORDER_NOTIFY_EMAIL
      ? {
          sender: emailSender,
          from: env.ORDER_FROM_EMAIL,
          notifyTo: env.ORDER_NOTIFY_EMAIL,
          ownerName: content.getProfile().preferredName,
        }
      : undefined;
  if (!mail) {
    app.log.warn(
      'Order emails are DISABLED (needs RESEND_API_KEY and ORDER_NOTIFY_EMAIL). Orders are still saved.',
    );
  }

  const orders = createOrdersService({
    repository: createOrdersRepository(db),
    turnstile,
    log: app.log,
    ...(mail ? { mail } : {}),
  });

  // Medium is optional: with no username (and nothing injected) `/v1/posts` serves only the
  // hand-kept links and never makes a network call.
  const medium =
    options.medium ??
    (env.MEDIUM_USERNAME ? createMediumFeedClient({ username: env.MEDIUM_USERNAME }) : undefined);
  if (!medium) {
    app.log.info('MEDIUM_USERNAME is not set: /v1/posts will list manual posts only.');
  }

  const posts = createPostsService({
    repository: createPostsRepository(db),
    manualPosts: content.getManualPosts(),
    medium,
    log: app.log,
    ...(options.now ? { now: options.now } : {}),
  });

  await app.register(routes, { content, guestbook, orders, posts, adminKey: env.ADMIN_KEY });

  return app;
}

export type App = Awaited<ReturnType<typeof buildApp>>;
