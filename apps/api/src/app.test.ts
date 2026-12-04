import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { errorResponseSchema, healthResponseSchema } from '@portfolio/shared';
import type { App } from './app.js';
import { buildTestApp } from './test-utils.js';

const WEB_ORIGIN = 'https://daniel.example';

describe('API skeleton', () => {
  let app: App;

  beforeAll(async () => {
    ({ app } = await buildTestApp({ env: { WEB_ORIGIN } }));
    // Test-only route (no POST routes exist yet) to exercise body parsing errors.
    // Must be registered before `ready()`; Fastify locks the route table after that.
    app.post('/__echo', async (request) => request.body);
    await app.ready();
  });

  afterAll(async () => {
    await app.close();
  });

  it('GET /health returns the shared health shape', async () => {
    const res = await app.inject({ method: 'GET', url: '/health' });
    expect(res.statusCode).toBe(200);
    expect(healthResponseSchema.parse(res.json()).status).toBe('ok');
  });

  it('sends security headers (helmet)', async () => {
    const res = await app.inject({ method: 'GET', url: '/health' });
    expect(res.headers['x-content-type-options']).toBe('nosniff');
  });

  it('unknown routes use the consistent error shape', async () => {
    const res = await app.inject({ method: 'GET', url: '/nope' });
    expect(res.statusCode).toBe(404);
    const body = errorResponseSchema.parse(res.json());
    expect(body.error.code).toBe('NOT_FOUND');
  });

  it('malformed JSON is reported as a 400 in the consistent error shape', async () => {
    const res = await app.inject({
      method: 'POST',
      url: '/__echo',
      headers: { 'content-type': 'application/json' },
      payload: '{ not json',
    });
    expect(res.statusCode).toBe(400);
    expect(errorResponseSchema.safeParse(res.json()).success).toBe(true);
  });

  it('CORS allows only the configured web origin', async () => {
    const allowed = await app.inject({
      method: 'GET',
      url: '/health',
      headers: { origin: WEB_ORIGIN },
    });
    expect(allowed.headers['access-control-allow-origin']).toBe(WEB_ORIGIN);

    const blocked = await app.inject({
      method: 'GET',
      url: '/health',
      headers: { origin: 'https://evil.example' },
    });
    expect(blocked.headers['access-control-allow-origin']).toBeUndefined();
  });
});

describe('the visitor’s address, which the rate limits count', () => {
  const PROXY = '10.0.0.1';

  async function addressSeen(trust: string | undefined, forwarded: string) {
    const { app } = await buildTestApp({ env: { TRUST_PROXY: trust } });
    app.get('/__ip', async (request) => ({ ip: request.ip }));
    await app.ready();
    const res = await app.inject({
      method: 'GET',
      url: '/__ip',
      remoteAddress: PROXY,
      headers: { 'x-forwarded-for': forwarded },
    });
    await app.close();
    return res.json<{ ip: string }>().ip;
  }

  it('ignores X-Forwarded-For when there is no proxy', async () => {
    expect(await addressSeen(undefined, '203.0.113.7')).toBe(PROXY);
    expect(await addressSeen('0', '203.0.113.7')).toBe(PROXY);
  });

  it('behind one proxy, takes what the proxy added, not what the visitor claimed', async () => {
    expect(await addressSeen('1', '1.2.3.4, 203.0.113.7')).toBe('203.0.113.7');
    expect(await addressSeen('true', '1.2.3.4, 203.0.113.7')).toBe('203.0.113.7');
  });

  it('behind two proxies, counts two from the end', async () => {
    expect(await addressSeen('2', '1.2.3.4, 203.0.113.7, 198.51.100.2')).toBe('203.0.113.7');
  });

  it('cannot be reset by making up a new address on each request', async () => {
    const { app } = await buildTestApp({ env: { TRUST_PROXY: '1' } });
    await app.ready();
    const remaining = async (claimed: string) => {
      const res = await app.inject({
        method: 'GET',
        url: '/v1/profile',
        remoteAddress: PROXY,
        headers: { 'x-forwarded-for': `${claimed}, 203.0.113.7` },
      });
      return res.headers['x-ratelimit-remaining'];
    };
    expect(await remaining('1.1.1.1')).toBe('99');
    expect(await remaining('2.2.2.2')).toBe('98');
    await app.close();
  });
});

describe('global rate limit', () => {
  it('returns 429 in the consistent error shape after 100 requests / minute, but never limits /health', async () => {
    const { app } = await buildTestApp();
    await app.ready();

    for (let i = 0; i < 100; i++) {
      await app.inject({ method: 'GET', url: '/v1/anything' });
    }
    const limited = await app.inject({ method: 'GET', url: '/v1/anything' });
    expect(limited.statusCode).toBe(429);
    expect(errorResponseSchema.parse(limited.json()).error.code).toBe('RATE_LIMITED');

    const health = await app.inject({ method: 'GET', url: '/health' });
    expect(health.statusCode).toBe(200);

    await app.close();
  });
});
