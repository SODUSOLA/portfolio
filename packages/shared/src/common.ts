import { z } from 'zod';

/**
 * Consistent error shape for every non-2xx API response (spec §9 "Conventions"):
 *   { "error": { "code": "VALIDATION_ERROR", "message": "..." } }
 */
export const errorResponseSchema = z.object({
  error: z.object({
    code: z.string(),
    message: z.string(),
  }),
});
export type ErrorResponse = z.infer<typeof errorResponseSchema>;

/** Response of `GET /health`. */
export const healthResponseSchema = z.object({
  status: z.literal('ok'),
  uptimeSeconds: z.number().nonnegative(),
});
export type HealthResponse = z.infer<typeof healthResponseSchema>;
