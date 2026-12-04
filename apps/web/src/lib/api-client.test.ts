import { describe, expect, it, vi } from 'vitest';
import { SubmitError, postGuestbookEntry, postOrder } from './api-client';

const input = { name: 'Ada', message: 'Hi', website: '', turnstileToken: 'tok' };
const json = (body: unknown, status: number) =>
  new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } });

describe('postGuestbookEntry', () => {
  it('POSTs JSON to /v1/guestbook', async () => {
    const fetchFn = vi.fn(async () => json({ status: 'pending' }, 201));
    await postGuestbookEntry(input, fetchFn);

    const [url, init] = fetchFn.mock.calls[0] as unknown as [string, RequestInit];
    expect(url).toBe('http://localhost:4000/v1/guestbook');
    expect(init.method).toBe('POST');
    expect(JSON.parse(init.body as string)).toEqual(input);
  });

  it("shows the API's own message for validation / captcha errors", async () => {
    const fetchFn = vi.fn(async () =>
      json({ error: { code: 'CAPTCHA_FAILED', message: 'CAPTCHA verification failed.' } }, 400),
    );
    await expect(postGuestbookEntry(input, fetchFn)).rejects.toThrow(
      'CAPTCHA verification failed.',
    );
  });

  it('uses a friendly message for rate limiting and unavailable spam checks', async () => {
    const limited = vi.fn(async () => json({ error: { code: 'RATE_LIMITED', message: 'x' } }, 429));
    await expect(postGuestbookEntry(input, limited)).rejects.toThrow(/few notes/);
    const down = vi.fn(async () =>
      json({ error: { code: 'CAPTCHA_UNAVAILABLE', message: 'x' } }, 503),
    );
    await expect(postGuestbookEntry(input, down)).rejects.toThrow(/spam check/);
  });

  it('turns network failures and unreadable errors into SubmitError', async () => {
    const offline = vi.fn(async () => {
      throw new TypeError('fetch failed');
    });
    await expect(postGuestbookEntry(input, offline)).rejects.toBeInstanceOf(SubmitError);

    const garbage = vi.fn(async () => new Response('<html>', { status: 500 }));
    await expect(postGuestbookEntry(input, garbage)).rejects.toThrow(/Something went wrong/);
  });
});

describe('postOrder', () => {
  const order = {
    name: 'Ada Lovelace',
    email: 'ada@example.com',
    ideaType: 'api_backend' as const,
    problem: 'Our invoices are reconciled by hand.',
    productKind: 'improve_existing' as const,
    stack: ['python' as const],
    timeline: 'flexible' as const,
    website: '',
    turnstileToken: 'tok',
  };

  it('POSTs JSON to /v1/orders and accepts { status: "received" }', async () => {
    const fetchFn = vi.fn(async () => json({ status: 'received' }, 201));
    await expect(postOrder(order, fetchFn)).resolves.toBeUndefined();

    const [url, init] = fetchFn.mock.calls[0] as unknown as [string, RequestInit];
    expect(url).toBe('http://localhost:4000/v1/orders');
    expect(init.method).toBe('POST');
    expect(JSON.parse(init.body as string)).toEqual(order);
  });

  it("shows the API's own message for validation / captcha errors", async () => {
    const fetchFn = vi.fn(async () =>
      json(
        { error: { code: 'VALIDATION_ERROR', message: 'email: Enter a valid email address' } },
        400,
      ),
    );
    await expect(postOrder(order, fetchFn)).rejects.toThrow('email: Enter a valid email address');
  });

  it('uses friendly wording for the order rate limit and an unavailable spam check', async () => {
    const limited = vi.fn(async () => json({ error: { code: 'RATE_LIMITED', message: 'x' } }, 429));
    await expect(postOrder(order, limited)).rejects.toThrow(/few orders/);
    const down = vi.fn(async () =>
      json({ error: { code: 'CAPTCHA_UNAVAILABLE', message: 'x' } }, 503),
    );
    await expect(postOrder(order, down)).rejects.toThrow(/spam check/);
  });

  it('turns network failures into a retryable SubmitError', async () => {
    const offline = vi.fn(async () => {
      throw new TypeError('fetch failed');
    });
    const error = await postOrder(order, offline).catch((e: unknown) => e);
    expect(error).toBeInstanceOf(SubmitError);
    expect((error as SubmitError).message).toMatch(/Could not reach the server/);
  });

  it('turns an unreadable server error into a generic SubmitError', async () => {
    const broken = vi.fn(async () => new Response('<html>oops</html>', { status: 502 }));
    await expect(postOrder(order, broken)).rejects.toThrow(/Something went wrong/);
  });

  it('refuses a reply that is not "received"', async () => {
    const odd = vi.fn(async () => json({ status: 'pending' }, 201));
    await expect(postOrder(order, odd)).rejects.toThrow();
  });
});
