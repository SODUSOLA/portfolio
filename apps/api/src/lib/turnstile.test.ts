import { describe, expect, it, vi } from 'vitest';
import { AppError } from './errors.js';
import { createTurnstileVerifier } from './turnstile.js';

const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } });

describe('createTurnstileVerifier', () => {
  it('returns true when Cloudflare says success', async () => {
    const fetchFn = vi.fn(async () => json({ success: true }));
    const verifier = createTurnstileVerifier({ secret: 's', fetchFn: fetchFn as typeof fetch });
    expect(await verifier.verify('token')).toBe(true);
  });

  it('returns false when Cloudflare says the token is invalid', async () => {
    const fetchFn = vi.fn(async () =>
      json({ success: false, 'error-codes': ['invalid-input-response'] }),
    );
    const verifier = createTurnstileVerifier({ secret: 's', fetchFn: fetchFn as typeof fetch });
    expect(await verifier.verify('bad')).toBe(false);
  });

  it('POSTs secret, token and visitor IP to the siteverify endpoint', async () => {
    const fetchFn = vi.fn(async (_url: string | URL | Request, _init?: RequestInit) =>
      json({ success: true }),
    );
    const verifier = createTurnstileVerifier({
      secret: 'my-secret',
      fetchFn: fetchFn as typeof fetch,
    });
    await verifier.verify('my-token', '203.0.113.5');

    const [url, init] = fetchFn.mock.calls[0]!;
    expect(String(url)).toBe('https://challenges.cloudflare.com/turnstile/v0/siteverify');
    expect(init?.method).toBe('POST');
    const form = new URLSearchParams(String(init?.body));
    expect(form.get('secret')).toBe('my-secret');
    expect(form.get('response')).toBe('my-token');
    expect(form.get('remoteip')).toBe('203.0.113.5');
  });

  it('omits remoteip when the IP is unknown', async () => {
    const fetchFn = vi.fn(async (_url: string | URL | Request, _init?: RequestInit) =>
      json({ success: true }),
    );
    const verifier = createTurnstileVerifier({ secret: 's', fetchFn: fetchFn as typeof fetch });
    await verifier.verify('t');
    const form = new URLSearchParams(String(fetchFn.mock.calls[0]![1]?.body));
    expect(form.has('remoteip')).toBe(false);
  });

  it.each([
    ['a network error', () => Promise.reject(new Error('ECONNRESET'))],
    ['an HTTP 500', async () => json({}, 500)],
    ['a non-JSON body', async () => new Response('<html>oops</html>', { status: 200 })],
    ['an unexpected JSON shape', async () => json({ ok: true })],
  ])('fails closed with a 503 AppError on %s', async (_label, behaviour) => {
    const verifier = createTurnstileVerifier({
      secret: 's',
      fetchFn: vi.fn(behaviour) as unknown as typeof fetch,
    });
    const error = await verifier.verify('t').catch((e: unknown) => e);
    expect(error).toBeInstanceOf(AppError);
    expect(error).toMatchObject({ statusCode: 503, code: 'CAPTCHA_UNAVAILABLE' });
  });

  it('times out instead of hanging when Cloudflare never answers', async () => {
    const hang = ((_url: string | URL | Request, init?: RequestInit) =>
      new Promise((_resolve, reject) => {
        init?.signal?.addEventListener('abort', () => reject(new Error('aborted')));
      })) as typeof fetch;
    const verifier = createTurnstileVerifier({ secret: 's', fetchFn: hang, timeoutMs: 20 });
    await expect(verifier.verify('t')).rejects.toMatchObject({ statusCode: 503 });
  });
});
