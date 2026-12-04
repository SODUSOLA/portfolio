import {
  errorResponseSchema,
  guestbookAdminEntrySchema,
  orderAdminEntrySchema,
  type GuestbookAdminEntry,
  type GuestbookStatus,
  type OrderAdminEntry,
  type OrderStatus,
} from '@portfolio/shared';
import { z } from 'zod';
import { API_URL } from './config';

/**
 * Browser calls to the key-protected `/v1/admin` endpoints, used by the /admin page. The key is
 * only ever sent as the `x-admin-key` header: never in an address, where logs would keep it.
 */

/** Carries a message fit to show on the page. `rejected` means the key itself was refused. */
export class AdminError extends Error {
  constructor(
    message: string,
    readonly rejected = false,
    readonly status?: number,
  ) {
    super(message);
    this.name = 'AdminError';
  }
}

export const KEY_REJECTED = 'That key was not accepted.';
const UNREACHABLE = 'Could not reach the server. Check your connection and try again.';
const FAILED = 'The server could not do that just now. Please try again.';

/** The newest this many of each status are all the API returns to an admin list. */
export const ADMIN_LIST_LIMIT = 200;

async function request<T>(
  key: string,
  path: string,
  schema: z.ZodType<T>,
  change: { status: string } | undefined,
  fetchFn: typeof fetch,
): Promise<T> {
  // A header can only carry plain printable characters; anything else cannot be the key.
  if (!/^[\x20-\x7e]+$/.test(key)) throw new AdminError(KEY_REJECTED, true, 401);

  let response: Response;
  try {
    response = await fetchFn(`${API_URL}${path}`, {
      method: change ? 'PATCH' : 'GET',
      cache: 'no-store',
      headers: { 'x-admin-key': key, ...(change ? { 'content-type': 'application/json' } : {}) },
      ...(change ? { body: JSON.stringify(change) } : {}),
    });
  } catch {
    throw new AdminError(UNREACHABLE);
  }

  const body: unknown = await response.json().catch(() => undefined);
  if (!response.ok) {
    const { status } = response;
    if (status === 401) throw new AdminError(KEY_REJECTED, true, status);
    if (status === 429) {
      throw new AdminError('Too many requests. Wait a minute, then try again.', false, status);
    }
    const error = errorResponseSchema.safeParse(body);
    // The API words its 4xx messages for people; anything else stays general.
    throw new AdminError(
      status < 500 && error.success ? error.data.error.message : FAILED,
      false,
      status,
    );
  }

  const parsed = schema.safeParse(body);
  if (!parsed.success) throw new AdminError(FAILED, false, response.status);
  return parsed.data;
}

export function listNotes(
  key: string,
  status: GuestbookStatus,
  fetchFn: typeof fetch = fetch,
): Promise<GuestbookAdminEntry[]> {
  const path = `/v1/admin/guestbook?status=${status}`;
  return request(key, path, z.array(guestbookAdminEntrySchema), undefined, fetchFn);
}

export function setNoteStatus(
  key: string,
  id: string,
  status: GuestbookStatus,
  fetchFn: typeof fetch = fetch,
): Promise<GuestbookAdminEntry> {
  const path = `/v1/admin/guestbook/${encodeURIComponent(id)}`;
  return request(key, path, guestbookAdminEntrySchema, { status }, fetchFn);
}

export function listOrders(
  key: string,
  status: OrderStatus,
  fetchFn: typeof fetch = fetch,
): Promise<OrderAdminEntry[]> {
  const path = `/v1/admin/orders?status=${status}`;
  return request(key, path, z.array(orderAdminEntrySchema), undefined, fetchFn);
}

export function setOrderStatus(
  key: string,
  id: string,
  status: OrderStatus,
  fetchFn: typeof fetch = fetch,
): Promise<OrderAdminEntry> {
  const path = `/v1/admin/orders/${encodeURIComponent(id)}`;
  return request(key, path, orderAdminEntrySchema, { status }, fetchFn);
}
