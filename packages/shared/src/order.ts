import { z } from 'zod';
import { boundedText, cleanText, idParamSchema } from './guestbook.js';

/**
 * Kitchen order ticket contract (Amendment 3 §D, §F, §G), shared by the API (validation) and the
 * web app (the form and the response types).
 *
 * A visitor "cooks up an idea": they pick ingredients (what kind of idea, what problem, what
 * stack, how soon) and Daniel gets an email. The text rules are the guestbook's (`cleanText`,
 * `boundedText`): control characters are dropped, the ends are trimmed, and nothing is
 * HTML-escaped on the way in (emails and pages escape when they output).
 */

// ---------- the choices ----------
// Keep these in sync with the Postgres enums; the API's schema test asserts they are equal.

export const ORDER_IDEA_TYPES = ['web_app', 'api_backend', 'data_ml', 'other'] as const;
export const orderIdeaTypeSchema = z.enum(ORDER_IDEA_TYPES);
export type OrderIdeaType = z.infer<typeof orderIdeaTypeSchema>;

export const ORDER_PRODUCT_KINDS = [
  'new_product',
  'improve_existing',
  'integration',
  'not_sure',
] as const;
export const orderProductKindSchema = z.enum(ORDER_PRODUCT_KINDS);
export type OrderProductKind = z.infer<typeof orderProductKindSchema>;

export const ORDER_STACKS = [
  'typescript_node',
  'python',
  'java',
  'react_nextjs',
  'postgres',
  'no_preference',
] as const;
export const orderStackSchema = z.enum(ORDER_STACKS);
export type OrderStack = z.infer<typeof orderStackSchema>;

export const ORDER_TIMELINES = ['asap', '1_month', '1_3_months', 'flexible'] as const;
export const orderTimelineSchema = z.enum(ORDER_TIMELINES);
export type OrderTimeline = z.infer<typeof orderTimelineSchema>;

/** Keep in sync with the Postgres enum. */
export const ORDER_STATUSES = ['new', 'replied', 'closed'] as const;
export const orderStatusSchema = z.enum(ORDER_STATUSES);
export type OrderStatus = z.infer<typeof orderStatusSchema>;

// ---------- plain-language names for the choices ----------

/**
 * What each choice is called when a person reads it: in the notification and confirmation emails,
 * and (Step 6) on the form. One list here, so the wording never differs between them. The stored
 * values stay as the codes above.
 */
export const ORDER_LABELS = {
  ideaType: {
    web_app: 'A web app',
    api_backend: 'An API or backend',
    data_ml: 'Data or machine learning',
    other: 'Something else',
  },
  productKind: {
    new_product: 'A brand new product',
    improve_existing: 'Improving something that already exists',
    integration: 'Connecting systems together',
    not_sure: 'Not sure yet',
  },
  stack: {
    typescript_node: 'TypeScript / Node.js',
    python: 'Python',
    java: 'Java',
    react_nextjs: 'React / Next.js',
    postgres: 'PostgreSQL',
    no_preference: 'No preference',
  },
  timeline: {
    asap: 'As soon as possible',
    '1_month': 'Within a month',
    '1_3_months': 'In one to three months',
    flexible: 'Flexible',
  },
} as const satisfies {
  ideaType: Record<OrderIdeaType, string>;
  productKind: Record<OrderProductKind, string>;
  stack: Record<OrderStack, string>;
  timeline: Record<OrderTimeline, string>;
};

// ---------- limits ----------

export const ORDER_NAME_MIN = 2;
export const ORDER_NAME_MAX = 80;
export const ORDER_EMAIL_MAX = 254;
export const ORDER_PROBLEM_MIN = 10;
export const ORDER_PROBLEM_MAX = 300;
export const ORDER_MESSAGE_MAX = 1000;

// ---------- the ingredients (stored as jsonb) ----------

/**
 * The stack is optional and may be left empty. Repeats are dropped, and "no preference" can't be
 * mixed with real choices (it would contradict them).
 */
const stackSchema = z
  .array(orderStackSchema)
  .max(ORDER_STACKS.length)
  .transform((stack) => [...new Set(stack)])
  .refine((stack) => !stack.includes('no_preference') || stack.length === 1, {
    message: 'Pick "No preference" on its own, or pick specific stacks',
  })
  .default([]);

export const orderIngredientsSchema = z.object({
  problem: boundedText(ORDER_PROBLEM_MAX, ORDER_PROBLEM_MIN),
  productKind: orderProductKindSchema,
  stack: stackSchema,
  timeline: orderTimelineSchema,
});
export type OrderIngredients = z.infer<typeof orderIngredientsSchema>;

// ---------- POST /v1/orders ----------

/** An email address: cleaned, then checked. The 254 cap is the SMTP maximum and the DB column size. */
const emailSchema = z
  .string()
  .max(ORDER_EMAIL_MAX * 4, `Must be at most ${ORDER_EMAIL_MAX} characters`)
  .transform(cleanText)
  .pipe(
    z
      .email('Enter a valid email address')
      .max(ORDER_EMAIL_MAX, `Must be at most ${ORDER_EMAIL_MAX} characters`),
  );

/** Optional free text. Blank (or only spaces) counts as "not given", so it is stored as NULL. */
const optionalMessageSchema = z
  .string()
  .max(ORDER_MESSAGE_MAX * 4, `Must be at most ${ORDER_MESSAGE_MAX} characters`)
  .transform(cleanText)
  .pipe(z.string().max(ORDER_MESSAGE_MAX, `Must be at most ${ORDER_MESSAGE_MAX} characters`))
  .transform((message) => (message === '' ? undefined : message))
  .optional();

export const createOrderSchema = z.object({
  name: boundedText(ORDER_NAME_MAX, ORDER_NAME_MIN),
  email: emailSchema,
  ideaType: orderIdeaTypeSchema,
  problem: orderIngredientsSchema.shape.problem,
  productKind: orderProductKindSchema,
  stack: stackSchema,
  timeline: orderTimelineSchema,
  message: optionalMessageSchema,
  /** Honeypot, exactly as on the guestbook: real visitors never see it, so it stays empty. */
  website: z.string().max(1000).optional().default(''),
  /** Cloudflare Turnstile token produced by the widget in the browser. */
  turnstileToken: z.string().min(1, 'Required').max(2048),
});
export type CreateOrderInput = z.infer<typeof createOrderSchema>;

/** Response of `POST /v1/orders`. Never the stored record (Amendment 3 §G). */
export const createOrderResponseSchema = z.object({ status: z.literal('received') });
export type CreateOrderResponse = z.infer<typeof createOrderResponseSchema>;

// ---------- admin ----------

export const orderAdminEntrySchema = z.object({
  id: z.uuid(),
  name: z.string(),
  email: z.string(),
  ideaType: orderIdeaTypeSchema,
  ingredients: orderIngredientsSchema,
  message: z.string().nullable(),
  status: orderStatusSchema,
  createdAt: z.iso.datetime(),
});
export type OrderAdminEntry = z.infer<typeof orderAdminEntrySchema>;

/** `GET /v1/admin/orders?status=new` (defaults to "new": the orders waiting for a reply). */
export const adminOrdersQuerySchema = z.object({
  status: orderStatusSchema.default('new'),
});

/** `PATCH /v1/admin/orders/:id` */
export const adminOrderUpdateSchema = z.object({ status: orderStatusSchema });

/** `:id` route parameter, the same shape as the guestbook's. */
export const orderIdParamSchema = idParamSchema;
