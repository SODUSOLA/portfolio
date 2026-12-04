import {
  createGuestbookEntryResponseSchema,
  createOrderResponseSchema,
  errorResponseSchema,
  type CreateGuestbookEntryInput,
  type CreateOrderInput,
} from '@portfolio/shared';
import { API_URL } from './config';

/**
 * Browser-side calls to the API (server components use `api.ts` instead). The guestbook form and
 * the Kitchen order ticket post from the browser. CORS on the API allows exactly this site's
 * origin.
 */

/** Carries a message that is safe to show the visitor. */
export class SubmitError extends Error {}

const SPAM_CHECK_DOWN = 'The spam check is unavailable right now. Please try again in a moment.';

/**
 * POST some JSON and return the parsed reply. Anything that goes wrong becomes a `SubmitError`
 * whose message is written for the visitor: `friendly` covers statuses worth their own wording
 * (rate limits, an unavailable spam check); otherwise the API's own message is used.
 */
async function postJson(
  path: string,
  body: unknown,
  friendly: Record<number, string>,
  fetchFn: typeof fetch,
): Promise<unknown> {
  let response: Response;
  try {
    response = await fetchFn(`${API_URL}${path}`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify(body),
    });
  } catch {
    throw new SubmitError('Could not reach the server. Check your connection and try again.');
  }

  if (!response.ok) {
    const error = errorResponseSchema.safeParse(await response.json().catch(() => undefined));
    // The API's own message is written for humans (validation errors, CAPTCHA failures, ...).
    throw new SubmitError(
      friendly[response.status] ??
        (error.success ? error.data.error.message : 'Something went wrong. Please try again.'),
    );
  }
  return response.json();
}

export async function postGuestbookEntry(
  input: Pick<CreateGuestbookEntryInput, 'name' | 'message' | 'turnstileToken' | 'website'>,
  fetchFn: typeof fetch = fetch,
): Promise<void> {
  const reply = await postJson(
    '/v1/guestbook',
    input,
    { 429: 'You have sent a few notes already. Please try again later.', 503: SPAM_CHECK_DOWN },
    fetchFn,
  );
  createGuestbookEntryResponseSchema.parse(reply);
}

/** Place a Kitchen order. The API answers `{ status: "received" }` and nothing else. */
export async function postOrder(
  input: CreateOrderInput,
  fetchFn: typeof fetch = fetch,
): Promise<void> {
  const reply = await postJson(
    '/v1/orders',
    input,
    { 429: 'You have placed a few orders already. Please try again later.', 503: SPAM_CHECK_DOWN },
    fetchFn,
  );
  createOrderResponseSchema.parse(reply);
}
