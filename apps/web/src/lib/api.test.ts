import { describe, expect, it, vi } from 'vitest';
import { z } from 'zod';
import { ApiError, apiGet } from './api';

const schema = z.object({ n: z.number() });
const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } });

describe('apiGet', () => {
  it('returns validated data and asks Next to revalidate', async () => {
    const fetchFn = vi.fn(async () => json({ n: 1 }));
    await expect(apiGet('/v1/x', schema, { revalidate: 60, fetchFn })).resolves.toEqual({ n: 1 });

    const [url, init] = fetchFn.mock.calls[0] as unknown as [
      string,
      RequestInit & { next: unknown },
    ];
    expect(url).toBe('http://localhost:4000/v1/x');
    expect(init.next).toEqual({ revalidate: 60 });
  });

  it('throws ApiError (never empty data) when the API is unreachable', async () => {
    const fetchFn = vi.fn(async () => {
      throw new TypeError('fetch failed');
    });
    await expect(apiGet('/v1/x', schema, { revalidate: 1, fetchFn })).rejects.toBeInstanceOf(
      ApiError,
    );
  });

  it('throws ApiError with the status for a non-2xx response', async () => {
    const fetchFn = vi.fn(async () => json({ error: { code: 'X', message: 'no' } }, 503));
    await expect(apiGet('/v1/x', schema, { revalidate: 1, fetchFn })).rejects.toMatchObject({
      name: 'ApiError',
      status: 503,
    });
  });

  it('throws ApiError when the body has an unexpected shape or is not JSON', async () => {
    const wrongShape = vi.fn(async () => json({ n: 'nope' }));
    await expect(apiGet('/v1/x', schema, { revalidate: 1, fetchFn: wrongShape })).rejects.toThrow(
      /unexpected shape/,
    );

    const notJson = vi.fn(async () => new Response('<html>', { status: 200 }));
    await expect(apiGet('/v1/x', schema, { revalidate: 1, fetchFn: notJson })).rejects.toThrow(
      /unexpected shape/,
    );
  });
});
