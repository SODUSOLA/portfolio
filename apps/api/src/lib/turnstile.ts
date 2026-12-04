import type { FastifyBaseLogger } from 'fastify';
import { z } from 'zod';
import { AppError } from './errors.js';

/**
 * Cloudflare Turnstile (spec §10): a privacy-friendly CAPTCHA. The browser widget produces a
 * one-time token; the server must confirm it with Cloudflare, otherwise anyone could skip the
 * widget and POST directly.
 */
export interface TurnstileVerifier {
  /**
   * Resolves `true` for a valid token and `false` for an invalid/expired/reused one.
   * Throws `AppError(503)` when Cloudflare itself can't be reached, so the request is rejected
   * instead of letting unverified traffic through ("fail closed").
   */
  verify(token: string, remoteIp?: string): Promise<boolean>;
}

const SITEVERIFY_URL = 'https://challenges.cloudflare.com/turnstile/v0/siteverify';
const siteverifyResponseSchema = z.object({ success: z.boolean() });

export function createTurnstileVerifier(options: {
  secret: string;
  /** Injectable for tests; defaults to the global `fetch`. */
  fetchFn?: typeof fetch;
  timeoutMs?: number;
}): TurnstileVerifier {
  const fetchFn = options.fetchFn ?? fetch;
  const timeoutMs = options.timeoutMs ?? 5_000;
  const unavailable = () =>
    new AppError(
      'CAPTCHA_UNAVAILABLE',
      'Could not verify the CAPTCHA right now. Please try again shortly.',
      503,
    );

  return {
    async verify(token, remoteIp) {
      const body = new URLSearchParams({ secret: options.secret, response: token });
      if (remoteIp) body.set('remoteip', remoteIp);

      let response: Response;
      try {
        response = await fetchFn(SITEVERIFY_URL, {
          method: 'POST',
          body,
          signal: AbortSignal.timeout(timeoutMs),
        });
      } catch {
        throw unavailable(); // network error or timeout
      }
      if (!response.ok) throw unavailable();

      const parsed = siteverifyResponseSchema.safeParse(await response.json().catch(() => null));
      if (!parsed.success) throw unavailable();
      return parsed.data.success;
    },
  };
}

/**
 * Used only when TURNSTILE_SECRET is not configured, which the env rules allow outside
 * production. Accepts every token so the guestbook can be developed without a Cloudflare account.
 */
export function createDisabledTurnstileVerifier(log: FastifyBaseLogger): TurnstileVerifier {
  log.warn('TURNSTILE_SECRET is not set: CAPTCHA verification is DISABLED (development only).');
  return { verify: async () => true };
}
