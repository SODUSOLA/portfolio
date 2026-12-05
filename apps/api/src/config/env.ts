import { z } from 'zod';

/**
 * All configuration comes from environment variables (spec §10: secrets in env only).
 * We validate once at startup so a typo in a deploy fails loudly and immediately,
 * instead of surfacing as a confusing runtime error on the first request.
 *
 * Required vs optional:
 *   DATABASE_URL     the server needs it to start (or an injected db, in tests).
 *   ADMIN_KEY        without it every /v1/admin request is rejected (fail closed).
 *   TURNSTILE_SECRET without it, CAPTCHA checks are skipped, which is only allowed OUTSIDE
 *                    production so local dev works without a Cloudflare account.
 *   RESEND_API_KEY   sends the order emails. Without it orders are still saved, and the emails
 *                    are skipped with a warning. If it is set, ORDER_NOTIFY_EMAIL must be too.
 * In production the first three are mandatory (see the check at the bottom of the schema), so
 * a deploy that forgot one fails immediately instead of running half-protected.
 */
const envSchema = z
  .object({
    NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
    HOST: z.string().default('0.0.0.0'),
    PORT: z.coerce.number().int().min(1).max(65535).default(4000),

    /** The one browser origin allowed by CORS (spec §10). Normalised to `scheme://host[:port]`. */
    WEB_ORIGIN: z
      .string()
      .url()
      .default('http://localhost:3000')
      .transform((value) => new URL(value).origin),

    /**
     * How many reverse proxies sit in front of the API (Render, Railway): `false` or `0` for
     * none, `true` meaning one. Too low and the rate limiter sees a proxy's IP, throttling every
     * visitor as one person; too high and visitors can fake their own. See `trustHops` in app.ts.
     */
    TRUST_PROXY: z
      .string()
      .regex(/^(true|false|[0-9])$/, 'TRUST_PROXY must be true, false or a number from 0 to 9')
      .default('false')
      .transform((value) => (value === 'true' ? 1 : value === 'false' ? 0 : Number(value))),

    /**
     * A header in which the host's edge network puts the visitor's address, e.g.
     * `cf-connecting-ip` on Render. When set, it wins over the `TRUST_PROXY` hop count. Only set it
     * if the edge ALWAYS overwrites that header: otherwise visitors can write their own address.
     */
    CLIENT_IP_HEADER: z
      .string()
      .trim()
      .toLowerCase()
      .regex(/^[a-z0-9-]+$/, 'CLIENT_IP_HEADER must be a header name such as cf-connecting-ip')
      .optional(),

    DATABASE_URL: z.string().url().optional(),
    ADMIN_KEY: z.string().min(16, 'ADMIN_KEY must be at least 16 characters').optional(),
    TURNSTILE_SECRET: z.string().min(1).optional(),
    RESEND_API_KEY: z.string().min(1).optional(),
    /** Daniel's inbox: where new-order notifications go, and where visitors' replies are sent. */
    ORDER_NOTIFY_EMAIL: z.email().optional(),
    /**
     * The "from" address of order emails: `me@domain.com` or `Name <me@domain.com>`. Defaults to
     * Resend's shared test sender, which only delivers to your own Resend account address. Resend
     * needs a verified sending domain before visitors can receive anything (a launch task).
     */
    ORDER_FROM_EMAIL: z
      .string()
      .trim()
      .regex(
        /^(?:[^<>@\r\n]+ <[^<>@\s]+@[^<>@\s]+>|[^<>@\s]+@[^<>@\s]+)$/,
        'ORDER_FROM_EMAIL must look like me@domain.com or Name <me@domain.com>',
      )
      .default('onboarding@resend.dev'),

    /**
     * Medium handle whose RSS feed feeds `/v1/posts`. A leading `@` is accepted and stripped
     * (`@daniel` and `daniel` are the same). Unset = no Medium posts, only the manual LinkedIn
     * links. The character check also guarantees it is safe to put in the feed URL.
     */
    MEDIUM_USERNAME: z
      .string()
      .trim()
      .transform((value) => value.replace(/^@/, ''))
      .pipe(
        z
          .string()
          .regex(
            /^[A-Za-z0-9._-]{1,60}$/,
            'MEDIUM_USERNAME may only contain letters, digits . _ -',
          ),
      )
      .optional(),
  })
  // Cross-field rule: production must have everything that protects the site.
  .superRefine((env, ctx) => {
    // A key with nowhere to send the notifications is a typo in the deploy: fail at startup.
    if (env.RESEND_API_KEY && !env.ORDER_NOTIFY_EMAIL) {
      ctx.addIssue({
        code: 'custom',
        path: ['ORDER_NOTIFY_EMAIL'],
        message: 'ORDER_NOTIFY_EMAIL is required when RESEND_API_KEY is set',
      });
    }
    if (env.NODE_ENV !== 'production') return;
    for (const key of ['DATABASE_URL', 'ADMIN_KEY', 'TURNSTILE_SECRET'] as const) {
      if (!env[key]) {
        ctx.addIssue({ code: 'custom', path: [key], message: `${key} is required in production` });
      }
    }
  });

export type Env = z.infer<typeof envSchema>;

/** Parse and validate an env-like object (defaults to `process.env`). Throws a readable error. */
export function loadEnv(source: NodeJS.ProcessEnv = process.env): Env {
  // `.env.example` ships with blank values (`DATABASE_URL=`). Treat blank as "not set" so a
  // freshly copied .env doesn't fail validation for variables we don't need yet.
  const cleaned = Object.fromEntries(Object.entries(source).filter(([, value]) => value !== ''));
  const result = envSchema.safeParse(cleaned);
  if (!result.success) {
    const details = result.error.issues
      .map((issue) => `  - ${issue.path.join('.') || '(root)'}: ${issue.message}`)
      .join('\n');
    throw new Error(`Invalid environment configuration:\n${details}`);
  }
  return result.data;
}
