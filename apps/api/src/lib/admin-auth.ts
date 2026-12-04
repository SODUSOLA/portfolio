import { createHash, timingSafeEqual } from 'node:crypto';
import type { preHandlerAsyncHookHandler } from 'fastify';
import { AppError } from './errors.js';

/**
 * Compare two strings in constant time (spec §9: "compared in constant time").
 *
 * A plain `===` stops at the first differing character, so response time could leak how much of a
 * guessed key was right. `timingSafeEqual` takes equal time regardless, but it requires inputs of
 * the same length, and comparing lengths first would leak the key length. Hashing both sides to
 * a fixed 32 bytes with SHA-256 solves both problems.
 */
export function safeEqual(a: string, b: string): boolean {
  const hashA = createHash('sha256').update(a).digest();
  const hashB = createHash('sha256').update(b).digest();
  return timingSafeEqual(hashA, hashB);
}

/**
 * Fastify hook that guards a route with the `x-admin-key` header.
 *
 * Fails closed: if ADMIN_KEY is not configured, EVERY request is rejected, so forgetting to set
 * the variable can never leave moderation open. Missing and wrong keys get the same response.
 */
export function requireAdminKey(adminKey: string | undefined): preHandlerAsyncHookHandler {
  return async (request) => {
    const header = request.headers['x-admin-key'];
    const provided = typeof header === 'string' ? header : '';

    if (!adminKey || !safeEqual(provided, adminKey)) {
      throw new AppError('UNAUTHORIZED', 'Missing or invalid admin key.', 401);
    }
  };
}
