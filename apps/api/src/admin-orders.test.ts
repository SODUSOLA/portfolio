import { eq } from 'drizzle-orm';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { errorResponseSchema, orderAdminEntrySchema } from '@portfolio/shared';
import { z } from 'zod';
import type { App } from './app.js';
import type { Db } from './db/client.js';
import { orders } from './db/schema.js';
import { buildTestApp } from './test-utils.js';

const ADMIN_KEY = 'test-admin-key-0123456789';
const NO_SUCH_ID = '00000000-0000-4000-8000-000000000000';

let app: App;
let db: Db;

/** A fresh fake client IP per request, so tests don't use up each other's rate-limit allowance. */
let ipCounter = 0;
const freshIp = () => {
  ipCounter += 1;
  return `10.3.${Math.floor(ipCounter / 250)}.${(ipCounter % 250) + 1}`;
};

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

const ingredients = {
  problem: 'Our invoices are reconciled by hand every month.',
  productKind: 'improve_existing' as const,
  stack: ['typescript_node' as const],
  timeline: '1_month' as const,
};
const order = (name: string, extra: object = {}) => ({
  name,
  email: `${name.toLowerCase()}@example.com`,
  ideaType: 'api_backend' as const,
  ingredients,
  ...extra,
});

const seed = () =>
  db
    .insert(orders)
    .values([
      order('n1', { createdAt: new Date('2026-01-01T00:00:00Z'), message: 'Call me' }),
      order('n2', { createdAt: new Date('2026-01-02T00:00:00Z') }),
      order('r1', { status: 'replied' }),
      order('c1', { status: 'closed' }),
    ])
    .returning();

beforeAll(async () => {
  ({ app, db } = await buildTestApp({ env: { ADMIN_KEY } }));
  await app.ready();
});
afterAll(async () => {
  await app.close();
});
beforeEach(async () => {
  await db.delete(orders);
});

describe('admin auth on the orders routes (x-admin-key)', () => {
  it('rejects missing, wrong and empty keys with 401 UNAUTHORIZED on both routes', async () => {
    const attempts = [
      admin('GET', '/v1/admin/orders', { key: null }),
      admin('GET', '/v1/admin/orders', { key: 'wrong-key-wrong-key-1234' }),
      admin('GET', '/v1/admin/orders', { key: '' }),
      admin('GET', '/v1/admin/orders', { key: ADMIN_KEY.slice(0, -1) }), // right prefix
      admin('GET', '/v1/admin/orders', { key: `${ADMIN_KEY}x` }), // right key + extra
      admin('PATCH', `/v1/admin/orders/${NO_SUCH_ID}`, {
        key: null,
        payload: { status: 'replied' },
      }),
      admin('PATCH', `/v1/admin/orders/${NO_SUCH_ID}`, {
        key: 'nope',
        payload: { status: 'replied' },
      }),
    ];
    for (const res of await Promise.all(attempts)) {
      expect(res.statusCode).toBe(401);
      expect(errorResponseSchema.parse(res.json()).error.code).toBe('UNAUTHORIZED');
    }
  });

  it('shows no order data to an unauthenticated caller', async () => {
    await seed();
    const res = await admin('GET', '/v1/admin/orders', { key: null });
    expect(res.statusCode).toBe(401);
    expect(res.body).not.toContain('example.com');
  });

  it('checks auth BEFORE the id, so nobody can probe which ids exist', async () => {
    const res = await admin('PATCH', `/v1/admin/orders/${NO_SUCH_ID}`, {
      key: null,
      payload: { status: 'replied' },
    });
    expect(res.statusCode).toBe(401); // not 404
  });

  it('fails closed: with no ADMIN_KEY configured, every request is rejected', async () => {
    const { app: openApp } = await buildTestApp(); // no ADMIN_KEY in env
    for (const key of ['', 'anything', ADMIN_KEY]) {
      const res = await openApp.inject({
        method: 'GET',
        url: '/v1/admin/orders',
        headers: { 'x-admin-key': key },
      });
      expect(res.statusCode).toBe(401);
    }
    await openApp.close();
  });

  it('rate-limits repeated attempts (30 per minute per IP) so the key cannot be brute-forced', async () => {
    const ip = '192.0.2.60';
    for (let i = 0; i < 30; i++) {
      expect((await admin('GET', '/v1/admin/orders', { key: `guess-${i}`, ip })).statusCode).toBe(
        401,
      );
    }
    const res = await admin('GET', '/v1/admin/orders', { key: 'guess-31', ip });
    expect(res.statusCode).toBe(429);
    expect(errorResponseSchema.parse(res.json()).error.code).toBe('RATE_LIMITED');
  });

  it('the public API has no way to list orders', async () => {
    await seed();
    const res = await app.inject({ method: 'GET', url: '/v1/orders', remoteAddress: freshIp() });
    expect(res.statusCode).toBe(404);
  });
});

describe('GET /v1/admin/orders', () => {
  it('lists the "new" queue by default, newest first, and is never cached', async () => {
    await seed();
    const res = await admin('GET', '/v1/admin/orders');
    expect(res.statusCode).toBe(200);
    const entries = z.array(orderAdminEntrySchema).parse(res.json());
    expect(entries.map((e) => e.name)).toEqual(['n2', 'n1']);
    expect(entries.every((e) => e.status === 'new')).toBe(true);
    expect(res.headers['cache-control']).toBe('no-store');
  });

  it('gives Daniel everything he needs to reply: email, ingredients, message', async () => {
    await seed();
    const entries = z
      .array(orderAdminEntrySchema)
      .parse((await admin('GET', '/v1/admin/orders')).json());
    const n1 = entries.find((e) => e.name === 'n1')!;
    expect(n1).toMatchObject({
      email: 'n1@example.com',
      ideaType: 'api_backend',
      ingredients,
      message: 'Call me',
    });
    expect(entries.find((e) => e.name === 'n2')!.message).toBeNull();
    expect(new Date(n1.createdAt).toISOString()).toBe('2026-01-01T00:00:00.000Z');
  });

  it('?status= filters by any status', async () => {
    await seed();
    const names = async (status: string) =>
      (await admin('GET', `/v1/admin/orders?status=${status}`))
        .json<{ name: string }[]>()
        .map((e) => e.name);
    expect(await names('new')).toEqual(['n2', 'n1']);
    expect(await names('replied')).toEqual(['r1']);
    expect(await names('closed')).toEqual(['c1']);
  });

  it('is an empty list (not an error) when nothing is waiting', async () => {
    const res = await admin('GET', '/v1/admin/orders');
    expect(res.statusCode).toBe(200);
    expect(res.json()).toEqual([]);
  });

  it('an invalid status is a 400 VALIDATION_ERROR', async () => {
    const res = await admin('GET', '/v1/admin/orders?status=deleted');
    expect(res.statusCode).toBe(400);
    expect(errorResponseSchema.parse(res.json()).error.code).toBe('VALIDATION_ERROR');
  });
});

describe('PATCH /v1/admin/orders/:id', () => {
  it('marks an order replied: returns the updated order, and it leaves the "new" queue', async () => {
    const [n1] = await seed();
    const res = await admin('PATCH', `/v1/admin/orders/${n1!.id}`, {
      payload: { status: 'replied' },
    });
    expect(res.statusCode).toBe(200);
    expect(res.headers['cache-control']).toBe('no-store');
    expect(orderAdminEntrySchema.parse(res.json())).toMatchObject({
      id: n1!.id,
      name: 'n1',
      status: 'replied',
    });

    const queue = (await admin('GET', '/v1/admin/orders')).json<{ id: string }[]>();
    expect(queue.map((e) => e.id)).not.toContain(n1!.id);
    const replied = (await admin('GET', '/v1/admin/orders?status=replied')).json<
      { id: string }[]
    >();
    expect(replied.map((e) => e.id)).toContain(n1!.id);
  });

  it('can close an order, and move one back to new (a mis-click is not permanent)', async () => {
    const [n1] = await seed();
    await admin('PATCH', `/v1/admin/orders/${n1!.id}`, { payload: { status: 'closed' } });
    const back = await admin('PATCH', `/v1/admin/orders/${n1!.id}`, {
      payload: { status: 'new' },
    });
    expect(back.json()).toMatchObject({ status: 'new' });
  });

  it('unknown id: 404 NOT_FOUND', async () => {
    const res = await admin('PATCH', `/v1/admin/orders/${NO_SUCH_ID}`, {
      payload: { status: 'replied' },
    });
    expect(res.statusCode).toBe(404);
    expect(errorResponseSchema.parse(res.json()).error.code).toBe('NOT_FOUND');
  });

  it.each([
    ['id is not a uuid', '/v1/admin/orders/not-a-uuid', { status: 'replied' }],
    ['status is not allowed', `/v1/admin/orders/${NO_SUCH_ID}`, { status: 'deleted' }],
    ['status missing', `/v1/admin/orders/${NO_SUCH_ID}`, {}],
  ])('400 VALIDATION_ERROR: %s', async (_label, url, payload) => {
    const res = await admin('PATCH', url, { payload });
    expect(res.statusCode).toBe(400);
    expect(errorResponseSchema.parse(res.json()).error.code).toBe('VALIDATION_ERROR');
  });

  it('cannot be used to edit anything but the status', async () => {
    const [n1] = await seed();
    await admin('PATCH', `/v1/admin/orders/${n1!.id}`, {
      payload: { status: 'replied', name: 'hacked', email: 'x@evil.test', message: 'hacked' },
    });
    const [row] = await db.select().from(orders).where(eq(orders.id, n1!.id));
    expect(row).toMatchObject({
      name: 'n1',
      email: 'n1@example.com',
      message: 'Call me',
      status: 'replied',
    });
  });
});

describe('end to end: order -> admin queue -> replied', () => {
  it('an order a visitor submits shows up in the queue, and leaves it once replied', async () => {
    const submit = await app.inject({
      method: 'POST',
      url: '/v1/orders',
      remoteAddress: freshIp(),
      payload: {
        name: 'Grace Hopper',
        email: 'grace@example.com',
        ideaType: 'data_ml',
        problem: 'We want to predict which customers will leave.',
        productKind: 'new_product',
        stack: ['python'],
        timeline: 'flexible',
        turnstileToken: 'tok',
      },
    });
    expect(submit.statusCode).toBe(201);

    const queue = z
      .array(orderAdminEntrySchema)
      .parse((await admin('GET', '/v1/admin/orders')).json());
    expect(queue).toHaveLength(1);
    expect(queue[0]).toMatchObject({
      name: 'Grace Hopper',
      email: 'grace@example.com',
      ideaType: 'data_ml',
      status: 'new',
    });

    await admin('PATCH', `/v1/admin/orders/${queue[0]!.id}`, { payload: { status: 'replied' } });
    expect((await admin('GET', '/v1/admin/orders')).json()).toEqual([]);
  });
});
