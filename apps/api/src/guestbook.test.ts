import { eq } from 'drizzle-orm';
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  GUESTBOOK_STATUSES as sharedStatuses,
  errorResponseSchema,
  guestbookAdminEntrySchema,
  guestbookPublicEntrySchema,
} from '@portfolio/shared';
import { z } from 'zod';
import type { App } from './app.js';
import type { Db } from './db/client.js';
import { GUESTBOOK_STATUSES as dbStatuses, guestbookEntries } from './db/schema.js';
import { AppError } from './lib/errors.js';
import type { TurnstileVerifier } from './lib/turnstile.js';
import { buildTestApp } from './test-utils.js';

const ADMIN_KEY = 'test-admin-key-0123456789';
const NO_SUCH_ID = '00000000-0000-4000-8000-000000000000';

let app: App;
let db: Db;
let turnstile: TurnstileVerifier;

/**
 * Every request gets its own fake client IP. The rate limiter keys on IP, so this keeps tests from
 * eating each other's allowance (the rate-limit tests deliberately reuse one IP instead).
 */
let ipCounter = 0;
const freshIp = () => {
  ipCounter += 1;
  return `10.1.${Math.floor(ipCounter / 250)}.${(ipCounter % 250) + 1}`;
};

const valid = { name: 'Ada', message: 'Lovely portfolio!', website: '', turnstileToken: 'tok-123' };

const postEntry = (payload: unknown, ip = freshIp()) =>
  app.inject({
    method: 'POST',
    url: '/v1/guestbook',
    remoteAddress: ip,
    payload: payload as object,
  });

const getPublic = () =>
  app.inject({ method: 'GET', url: '/v1/guestbook', remoteAddress: freshIp() });

const admin = (
  method: 'GET' | 'PATCH',
  url: string,
  options: { key?: string | null; payload?: object; ip?: string } = {},
) => {
  const key = options.key === undefined ? ADMIN_KEY : options.key;
  return app.inject({
    method,
    url,
    remoteAddress: options.ip ?? freshIp(),
    headers: key === null ? {} : { 'x-admin-key': key },
    ...(options.payload ? { payload: options.payload } : {}),
  });
};

const allRows = () => db.select().from(guestbookEntries);

beforeAll(async () => {
  ({ app, db, turnstile } = await buildTestApp({ env: { ADMIN_KEY } }));
  await app.ready();
});

afterAll(async () => {
  await app.close();
});

beforeEach(async () => {
  await db.delete(guestbookEntries);
  vi.mocked(turnstile.verify).mockReset().mockResolvedValue(true);
});

describe('schema constants', () => {
  it('the shared status list matches the Postgres enum', () => {
    expect([...sharedStatuses]).toEqual([...dbStatuses]);
  });
});

describe('POST /v1/guestbook', () => {
  it('201 { status: "pending" }; saved as pending; NOT visible publicly; CAPTCHA checked with token and IP', async () => {
    const res = await postEntry(valid, '203.0.113.7');
    expect(res.statusCode).toBe(201);
    expect(res.json()).toEqual({ status: 'pending' });

    const rows = await allRows();
    expect(rows).toHaveLength(1);
    expect(rows[0]).toMatchObject({ name: 'Ada', message: 'Lovely portfolio!', status: 'pending' });
    expect(turnstile.verify).toHaveBeenCalledWith('tok-123', '203.0.113.7');

    expect((await getPublic()).json()).toEqual([]);
  });

  it('works when the honeypot field is omitted entirely', async () => {
    const { website: _omit, ...withoutHoneypot } = valid;
    expect((await postEntry(withoutHoneypot)).statusCode).toBe(201);
    expect(await allRows()).toHaveLength(1);
  });

  it('trims and strips control characters, and stores HTML as inert plain text', async () => {
    const res = await postEntry({
      ...valid,
      name: '  Ada\u0000  ',
      message: '<script>alert(1)</script> & <b>hi</b>',
    });
    expect(res.statusCode).toBe(201);
    const [row] = await allRows();
    expect(row?.name).toBe('Ada');
    expect(row?.message).toBe('<script>alert(1)</script> & <b>hi</b>'); // stored literally
  });

  it('honeypot filled: looks like a success to the bot, but saves nothing and skips the CAPTCHA call', async () => {
    const res = await postEntry({ ...valid, website: 'https://spam.example' });
    expect(res.statusCode).toBe(201);
    expect(res.json()).toEqual({ status: 'pending' });
    expect(await allRows()).toHaveLength(0);
    expect(turnstile.verify).not.toHaveBeenCalled();
  });

  it('CAPTCHA rejected: 400 CAPTCHA_FAILED and nothing saved', async () => {
    vi.mocked(turnstile.verify).mockResolvedValue(false);
    const res = await postEntry(valid);
    expect(res.statusCode).toBe(400);
    expect(errorResponseSchema.parse(res.json()).error.code).toBe('CAPTCHA_FAILED');
    expect(await allRows()).toHaveLength(0);
  });

  it('Cloudflare unreachable: fails closed with 503 and nothing saved', async () => {
    vi.mocked(turnstile.verify).mockRejectedValue(
      new AppError('CAPTCHA_UNAVAILABLE', 'try later', 503),
    );
    const res = await postEntry(valid);
    expect(res.statusCode).toBe(503);
    expect(errorResponseSchema.parse(res.json()).error.code).toBe('CAPTCHA_UNAVAILABLE');
    expect(await allRows()).toHaveLength(0);
  });

  it.each([
    ['missing name', { ...valid, name: undefined }],
    ['name over 40 chars', { ...valid, name: 'x'.repeat(41) }],
    ['whitespace-only name', { ...valid, name: '   ' }],
    ['missing message', { ...valid, message: undefined }],
    ['message over 280 chars', { ...valid, message: 'x'.repeat(281) }],
    ['control-characters-only message', { ...valid, message: '\u0000\u0001\u0002' }],
    ['missing token', { ...valid, turnstileToken: undefined }],
    ['empty token', { ...valid, turnstileToken: '' }],
    ['name not a string', { ...valid, name: 42 }],
    ['message is an object', { ...valid, message: { $gt: '' } }],
    ['empty object', {}],
  ])('400 VALIDATION_ERROR and nothing saved: %s', async (_label, payload) => {
    const res = await postEntry(payload);
    expect(res.statusCode).toBe(400);
    expect(errorResponseSchema.parse(res.json()).error.code).toBe('VALIDATION_ERROR');
    expect(await allRows()).toHaveLength(0);
    expect(turnstile.verify).not.toHaveBeenCalled();
  });

  it('exact limits (40 / 280) are accepted', async () => {
    const res = await postEntry({ ...valid, name: 'x'.repeat(40), message: 'y'.repeat(280) });
    expect(res.statusCode).toBe(201);
  });

  it('malformed JSON: 400 in the consistent error shape', async () => {
    const res = await app.inject({
      method: 'POST',
      url: '/v1/guestbook',
      remoteAddress: freshIp(),
      headers: { 'content-type': 'application/json' },
      payload: '{ not json',
    });
    expect(res.statusCode).toBe(400);
    expect(errorResponseSchema.safeParse(res.json()).success).toBe(true);
  });

  it('no body: 400 VALIDATION_ERROR', async () => {
    const res = await app.inject({
      method: 'POST',
      url: '/v1/guestbook',
      remoteAddress: freshIp(),
    });
    expect(res.statusCode).toBe(400);
    expect(errorResponseSchema.parse(res.json()).error.code).toBe('VALIDATION_ERROR');
  });

  it('JSON sent as text/plain is NOT parsed as JSON (a cross-site "simple" form POST cannot submit)', async () => {
    const res = await app.inject({
      method: 'POST',
      url: '/v1/guestbook',
      remoteAddress: freshIp(),
      headers: { 'content-type': 'text/plain' },
      payload: JSON.stringify(valid), // perfectly valid JSON, but declared as text/plain
    });
    expect(res.statusCode).toBe(400);
    expect(errorResponseSchema.parse(res.json()).error.code).toBe('VALIDATION_ERROR');
    expect(await allRows()).toHaveLength(0);
  });

  it('unsupported content types (e.g. XML) get 415', async () => {
    const res = await app.inject({
      method: 'POST',
      url: '/v1/guestbook',
      remoteAddress: freshIp(),
      headers: { 'content-type': 'application/xml' },
      payload: '<a/>',
    });
    expect(res.statusCode).toBe(415);
    expect(errorResponseSchema.parse(res.json()).error.code).toBe('UNSUPPORTED_MEDIA_TYPE');
  });

  it('oversized body (> 16 KB): 413', async () => {
    const res = await postEntry({ ...valid, website: 'x'.repeat(20_000) });
    expect(res.statusCode).toBe(413);
    expect(errorResponseSchema.parse(res.json()).error.code).toBe('PAYLOAD_TOO_LARGE');
  });

  it('SQL-injection-looking text is stored as plain data', async () => {
    const nasty = `Robert'); DROP TABLE guestbook_entries;--`;
    expect((await postEntry({ ...valid, message: nasty })).statusCode).toBe(201);
    const rows = await allRows(); // table still exists
    expect(rows[0]?.message).toBe(nasty);
  });
});

describe('POST /v1/guestbook rate limit (5 per hour per IP)', () => {
  it('allows 5, then 429 RATE_LIMITED for that IP only; GET is unaffected', async () => {
    const ip = '198.51.100.9';
    for (let i = 0; i < 5; i++) {
      expect((await postEntry(valid, ip)).statusCode).toBe(201);
    }

    const limited = await postEntry(valid, ip);
    expect(limited.statusCode).toBe(429);
    expect(errorResponseSchema.parse(limited.json()).error.code).toBe('RATE_LIMITED');
    expect(await allRows()).toHaveLength(5); // the 6th was never processed

    expect((await postEntry(valid, '198.51.100.10')).statusCode).toBe(201); // another visitor
    expect((await getPublic()).statusCode).toBe(200);
  });

  it('honeypot submissions count toward the limit too (so bots cannot hammer it for free)', async () => {
    const ip = '198.51.100.20';
    for (let i = 0; i < 5; i++) await postEntry({ ...valid, website: 'bot' }, ip);
    expect((await postEntry(valid, ip)).statusCode).toBe(429);
  });
});

describe('GET /v1/guestbook (public)', () => {
  const at = (iso: string) => new Date(iso);

  it('returns approved entries only, newest first, without the status field', async () => {
    await db.insert(guestbookEntries).values([
      { name: 'old', message: 'm', status: 'approved', createdAt: at('2026-01-01T00:00:00Z') },
      { name: 'new', message: 'm', status: 'approved', createdAt: at('2026-03-01T00:00:00Z') },
      { name: 'mid', message: 'm', status: 'approved', createdAt: at('2026-02-01T00:00:00Z') },
      { name: 'waiting', message: 'm', status: 'pending', createdAt: at('2026-04-01T00:00:00Z') },
      { name: 'nope', message: 'm', status: 'rejected', createdAt: at('2026-05-01T00:00:00Z') },
    ]);

    const res = await getPublic();
    expect(res.statusCode).toBe(200);
    const entries = z.array(guestbookPublicEntrySchema).parse(res.json());
    expect(entries.map((e) => e.name)).toEqual(['new', 'mid', 'old']);
    expect(Object.keys(entries[0] ?? {}).sort()).toEqual(['createdAt', 'id', 'message', 'name']);
    expect(res.headers['cache-control']).toBe('public, max-age=30');
  });

  it('is an empty array when nothing is approved', async () => {
    expect((await getPublic()).json()).toEqual([]);
  });

  it('caps the response at the 100 newest entries', async () => {
    await db.insert(guestbookEntries).values(
      Array.from({ length: 105 }, (_, i) => ({
        name: `n${i}`,
        message: 'm',
        status: 'approved' as const,
        createdAt: new Date(Date.UTC(2026, 0, 1, 0, i)),
      })),
    );
    const entries = (await getPublic()).json<{ name: string }[]>();
    expect(entries).toHaveLength(100);
    expect(entries[0]?.name).toBe('n104'); // newest first
  });

  it('returns names and messages as plain strings (never HTML-escaped or interpreted)', async () => {
    await db
      .insert(guestbookEntries)
      .values({ name: '<i>x</i>', message: 'a & b < c', status: 'approved' });
    const [entry] = (await getPublic()).json<{ name: string; message: string }[]>();
    expect(entry).toMatchObject({ name: '<i>x</i>', message: 'a & b < c' });
  });
});

describe('admin auth (x-admin-key)', () => {
  it('rejects missing, wrong and empty keys with 401 UNAUTHORIZED on every admin route', async () => {
    const attempts = [
      admin('GET', '/v1/admin/guestbook', { key: null }),
      admin('GET', '/v1/admin/guestbook', { key: 'wrong-key-wrong-key-1234' }),
      admin('GET', '/v1/admin/guestbook', { key: '' }),
      admin('GET', '/v1/admin/guestbook', { key: ADMIN_KEY.slice(0, -1) }), // right prefix
      admin('GET', '/v1/admin/guestbook', { key: `${ADMIN_KEY}x` }), // right key + extra
      admin('PATCH', `/v1/admin/guestbook/${NO_SUCH_ID}`, {
        key: null,
        payload: { status: 'approved' },
      }),
      admin('PATCH', `/v1/admin/guestbook/${NO_SUCH_ID}`, {
        key: 'nope',
        payload: { status: 'approved' },
      }),
    ];
    for (const res of await Promise.all(attempts)) {
      expect(res.statusCode).toBe(401);
      expect(errorResponseSchema.parse(res.json()).error.code).toBe('UNAUTHORIZED');
    }
  });

  it('auth is checked BEFORE the id, so an unauthenticated caller cannot probe which ids exist', async () => {
    const res = await admin('PATCH', `/v1/admin/guestbook/${NO_SUCH_ID}`, {
      key: null,
      payload: { status: 'approved' },
    });
    expect(res.statusCode).toBe(401); // not 404
  });

  it('fails closed: with no ADMIN_KEY configured, every request is rejected', async () => {
    const { app: openApp } = await buildTestApp(); // no ADMIN_KEY in env
    for (const key of ['', 'anything', ADMIN_KEY]) {
      const res = await openApp.inject({
        method: 'GET',
        url: '/v1/admin/guestbook',
        headers: { 'x-admin-key': key },
      });
      expect(res.statusCode).toBe(401);
    }
    await openApp.close();
  });

  it('rate-limits repeated attempts (30 per minute per IP) so the key cannot be brute-forced', async () => {
    const ip = '192.0.2.50';
    for (let i = 0; i < 30; i++) {
      expect(
        (await admin('GET', '/v1/admin/guestbook', { key: `guess-${i}`, ip })).statusCode,
      ).toBe(401);
    }
    const res = await admin('GET', '/v1/admin/guestbook', { key: 'guess-31', ip });
    expect(res.statusCode).toBe(429);
    expect(errorResponseSchema.parse(res.json()).error.code).toBe('RATE_LIMITED');
  });
});

describe('admin moderation', () => {
  const seed = () =>
    db
      .insert(guestbookEntries)
      .values([
        {
          name: 'p1',
          message: 'm',
          status: 'pending',
          createdAt: new Date('2026-01-01T00:00:00Z'),
        },
        {
          name: 'p2',
          message: 'm',
          status: 'pending',
          createdAt: new Date('2026-01-02T00:00:00Z'),
        },
        { name: 'a1', message: 'm', status: 'approved' },
        { name: 'r1', message: 'm', status: 'rejected' },
      ])
      .returning();

  it('GET lists the pending queue by default (newest first), with status, and is never cached', async () => {
    await seed();
    const res = await admin('GET', '/v1/admin/guestbook');
    expect(res.statusCode).toBe(200);
    const entries = z.array(guestbookAdminEntrySchema).parse(res.json());
    expect(entries.map((e) => e.name)).toEqual(['p2', 'p1']);
    expect(entries.every((e) => e.status === 'pending')).toBe(true);
    expect(res.headers['cache-control']).toBe('no-store');
  });

  it('GET ?status= filters by any status', async () => {
    await seed();
    const names = async (status: string) =>
      (await admin('GET', `/v1/admin/guestbook?status=${status}`))
        .json<{ name: string }[]>()
        .map((e) => e.name);
    expect(await names('approved')).toEqual(['a1']);
    expect(await names('rejected')).toEqual(['r1']);
    expect(await names('pending')).toEqual(['p2', 'p1']);
  });

  it('GET with an invalid status is a 400 VALIDATION_ERROR', async () => {
    const res = await admin('GET', '/v1/admin/guestbook?status=deleted');
    expect(res.statusCode).toBe(400);
    expect(errorResponseSchema.parse(res.json()).error.code).toBe('VALIDATION_ERROR');
  });

  it('PATCH approve: returns the updated entry, and it then appears on the public wall', async () => {
    const [p1] = await seed();
    const res = await admin('PATCH', `/v1/admin/guestbook/${p1!.id}`, {
      payload: { status: 'approved' },
    });
    expect(res.statusCode).toBe(200);
    expect(guestbookAdminEntrySchema.parse(res.json())).toMatchObject({
      id: p1!.id,
      status: 'approved',
    });

    const wall = (await getPublic()).json<{ id: string }[]>().map((e) => e.id);
    expect(wall).toContain(p1!.id);
  });

  it('PATCH reject (or un-approve): removes it from the public wall', async () => {
    const rows = await seed();
    const approved = rows.find((r) => r.name === 'a1')!;
    expect((await getPublic()).json<{ id: string }[]>().map((e) => e.id)).toContain(approved.id);

    const res = await admin('PATCH', `/v1/admin/guestbook/${approved.id}`, {
      payload: { status: 'rejected' },
    });
    expect(res.statusCode).toBe(200);
    expect((await getPublic()).json<{ id: string }[]>().map((e) => e.id)).not.toContain(
      approved.id,
    );
  });

  it('PATCH unknown id: 404 NOT_FOUND', async () => {
    const res = await admin('PATCH', `/v1/admin/guestbook/${NO_SUCH_ID}`, {
      payload: { status: 'approved' },
    });
    expect(res.statusCode).toBe(404);
    expect(errorResponseSchema.parse(res.json()).error.code).toBe('NOT_FOUND');
  });

  it.each([
    ['id is not a uuid', '/v1/admin/guestbook/not-a-uuid', { status: 'approved' }],
    ['status is not allowed', `/v1/admin/guestbook/${NO_SUCH_ID}`, { status: 'deleted' }],
    ['status missing', `/v1/admin/guestbook/${NO_SUCH_ID}`, {}],
  ])('PATCH 400 VALIDATION_ERROR: %s', async (_label, url, payload) => {
    const res = await admin('PATCH', url, { payload });
    expect(res.statusCode).toBe(400);
    expect(errorResponseSchema.parse(res.json()).error.code).toBe('VALIDATION_ERROR');
  });

  it('PATCH cannot be used to edit anything but the status', async () => {
    const [p1] = await seed();
    await admin('PATCH', `/v1/admin/guestbook/${p1!.id}`, {
      payload: { status: 'approved', name: 'hacked', message: 'hacked' },
    });
    const [row] = await db.select().from(guestbookEntries).where(eq(guestbookEntries.id, p1!.id));
    expect(row).toMatchObject({ name: 'p1', message: 'm', status: 'approved' });
  });
});

describe('end to end: submit -> moderate -> publish', () => {
  it('a visitor entry only appears publicly after Daniel approves it', async () => {
    expect((await postEntry({ ...valid, name: 'Rita', message: 'Hire him!' })).statusCode).toBe(
      201,
    );
    expect((await getPublic()).json()).toEqual([]); // not visible yet

    const queue = (await admin('GET', '/v1/admin/guestbook')).json<
      { id: string; name: string }[]
    >();
    expect(queue.map((e) => e.name)).toEqual(['Rita']);

    await admin('PATCH', `/v1/admin/guestbook/${queue[0]!.id}`, {
      payload: { status: 'approved' },
    });

    const wall = (await getPublic()).json<{ name: string; message: string }[]>();
    expect(wall).toMatchObject([{ name: 'Rita', message: 'Hire him!' }]);
    expect((await admin('GET', '/v1/admin/guestbook')).json()).toEqual([]); // queue is empty
  });
});
