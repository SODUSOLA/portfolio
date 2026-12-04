import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { createOrderResponseSchema, errorResponseSchema } from '@portfolio/shared';
import type { App } from './app.js';
import type { Db } from './db/client.js';
import { guestbookEntries, orders } from './db/schema.js';
import type { EmailMessage, EmailSender } from './lib/email.js';
import { AppError } from './lib/errors.js';
import type { TurnstileVerifier } from './lib/turnstile.js';
import { buildTestApp } from './test-utils.js';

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
  return `10.2.${Math.floor(ipCounter / 250)}.${(ipCounter % 250) + 1}`;
};

const valid = {
  name: 'Ada Lovelace',
  email: 'ada@example.com',
  ideaType: 'api_backend',
  problem: 'Our invoices are reconciled by hand every month.',
  productKind: 'improve_existing',
  stack: ['typescript_node', 'postgres'],
  timeline: '1_3_months',
  message: 'Happy to jump on a call.',
  website: '',
  turnstileToken: 'tok-123',
};

const postOrder = (payload: unknown, ip = freshIp()) =>
  app.inject({ method: 'POST', url: '/v1/orders', remoteAddress: ip, payload: payload as object });

const allRows = () => db.select().from(orders);

beforeAll(async () => {
  ({ app, db, turnstile } = await buildTestApp());
  await app.ready();
});
afterAll(async () => {
  await app.close();
});
beforeEach(async () => {
  await db.delete(orders);
  vi.mocked(turnstile.verify).mockReset().mockResolvedValue(true);
});

describe('POST /v1/orders: a valid order', () => {
  it('replies 201 { status: "received" } and nothing else (never the stored record)', async () => {
    const res = await postOrder(valid);
    expect(res.statusCode).toBe(201);
    expect(res.json()).toEqual({ status: 'received' });
    expect(createOrderResponseSchema.parse(res.json())).toEqual({ status: 'received' });
  });

  it('saves it as "new", with the ingredients grouped as the table expects', async () => {
    await postOrder(valid);
    const [row] = await allRows();
    expect(row).toMatchObject({
      name: 'Ada Lovelace',
      email: 'ada@example.com',
      ideaType: 'api_backend',
      message: 'Happy to jump on a call.',
      status: 'new',
      ingredients: {
        problem: 'Our invoices are reconciled by hand every month.',
        productKind: 'improve_existing',
        stack: ['typescript_node', 'postgres'],
        timeline: '1_3_months',
      },
    });
  });

  it('checks the CAPTCHA token with the visitor IP', async () => {
    await postOrder(valid, '203.0.113.7');
    expect(turnstile.verify).toHaveBeenCalledWith('tok-123', '203.0.113.7');
  });

  it('stores a missing or blank message as NULL, and an empty stack as an empty list', async () => {
    const { message: _message, stack: _stack, ...rest } = valid;
    await postOrder(rest);
    await postOrder({ ...valid, message: '   ' });
    const rows = await allRows();
    expect(rows).toHaveLength(2);
    for (const row of rows) expect(row.message).toBeNull();
    expect(rows[0]?.ingredients.stack).toEqual([]);
  });

  it('works when the honeypot field is omitted entirely', async () => {
    const { website: _website, ...rest } = valid;
    expect((await postOrder(rest)).statusCode).toBe(201);
    expect(await allRows()).toHaveLength(1);
  });

  it('trims text and strips control characters before saving', async () => {
    await postOrder({ ...valid, name: '  Ada\u0000  ', email: ' ada@example.com ' });
    const [row] = await allRows();
    expect(row?.name).toBe('Ada');
    expect(row?.email).toBe('ada@example.com');
  });

  it('keeps markup as plain text (emails and pages escape on output, not the database)', async () => {
    await postOrder({ ...valid, message: '<script>alert(1)</script>' });
    expect((await allRows())[0]?.message).toBe('<script>alert(1)</script>');
  });

  it('ignores a status (or id) smuggled into the body: new orders are always "new"', async () => {
    await postOrder({ ...valid, status: 'closed', id: '00000000-0000-4000-8000-000000000000' });
    const [row] = await allRows();
    expect(row?.status).toBe('new');
    expect(row?.id).not.toBe('00000000-0000-4000-8000-000000000000');
  });
});

describe('POST /v1/orders: validation', () => {
  const expectRejected = async (payload: unknown, field: string) => {
    const res = await postOrder(payload);
    expect(res.statusCode, field).toBe(400);
    const error = errorResponseSchema.parse(res.json()).error;
    expect(error.code).toBe('VALIDATION_ERROR');
    expect(error.message, field).toContain(field);
    expect(await allRows(), field).toHaveLength(0); // nothing saved
    expect(turnstile.verify).not.toHaveBeenCalled(); // and no CAPTCHA call wasted on junk
  };

  it('rejects a name that is too short or too long', async () => {
    await expectRejected({ ...valid, name: 'A' }, 'name');
    await expectRejected({ ...valid, name: 'x'.repeat(81) }, 'name');
  });

  it('rejects a bad email', async () => {
    await expectRejected({ ...valid, email: 'not-an-email' }, 'email');
    await expectRejected({ ...valid, email: '' }, 'email');
  });

  it('rejects a problem that is too short or too long', async () => {
    await expectRejected({ ...valid, problem: 'too short' }, 'problem');
    await expectRejected({ ...valid, problem: 'x'.repeat(301) }, 'problem');
  });

  it('rejects choices that are not on the list', async () => {
    await expectRejected({ ...valid, ideaType: 'mobile_app' }, 'ideaType');
    await expectRejected({ ...valid, productKind: 'clone' }, 'productKind');
    await expectRejected({ ...valid, timeline: 'yesterday' }, 'timeline');
    await expectRejected({ ...valid, stack: ['cobol'] }, 'stack');
    await expectRejected({ ...valid, stack: ['no_preference', 'python'] }, 'stack');
  });

  it('rejects an overlong message', async () => {
    await expectRejected({ ...valid, message: 'x'.repeat(1001) }, 'message');
  });

  it('rejects a missing field and a missing CAPTCHA token', async () => {
    const { ideaType: _ideaType, ...noIdea } = valid;
    await expectRejected(noIdea, 'ideaType');
    const { turnstileToken: _token, ...noToken } = valid;
    await expectRejected(noToken, 'turnstileToken');
  });

  it('rejects a body that is not an object', async () => {
    const res = await app.inject({
      method: 'POST',
      url: '/v1/orders',
      remoteAddress: freshIp(),
      headers: { 'content-type': 'application/json' },
      payload: '"just a string"',
    });
    expect(res.statusCode).toBe(400);
    expect(errorResponseSchema.parse(res.json()).error.code).toBe('VALIDATION_ERROR');
  });

  it('rejects broken JSON with a 400', async () => {
    const res = await app.inject({
      method: 'POST',
      url: '/v1/orders',
      remoteAddress: freshIp(),
      headers: { 'content-type': 'application/json' },
      payload: '{"name": ',
    });
    expect(res.statusCode).toBe(400);
  });

  it('rejects a body that is not JSON with 415', async () => {
    const res = await app.inject({
      method: 'POST',
      url: '/v1/orders',
      remoteAddress: freshIp(),
      headers: { 'content-type': 'application/xml' },
      payload: '<a/>',
    });
    expect(res.statusCode).toBe(415);
    expect(errorResponseSchema.parse(res.json()).error.code).toBe('UNSUPPORTED_MEDIA_TYPE');
  });

  it('stores SQL-looking text as plain data', async () => {
    const nasty = `Robert'); DROP TABLE orders;--`;
    expect((await postOrder({ ...valid, message: nasty })).statusCode).toBe(201);
    expect((await allRows())[0]?.message).toBe(nasty); // and the table is still there
  });

  it('rejects an oversized body (> 16 KB) with 413 before parsing it', async () => {
    const res = await postOrder({ ...valid, message: 'x'.repeat(20_000) });
    expect(res.statusCode).toBe(413);
    expect(await allRows()).toHaveLength(0);
  });
});

describe('POST /v1/orders: spam controls', () => {
  it('honeypot filled: looks like a success to the bot, but saves nothing and skips the CAPTCHA call', async () => {
    const res = await postOrder({ ...valid, website: 'http://spam.example' });
    expect(res.statusCode).toBe(201);
    expect(res.json()).toEqual({ status: 'received' });
    expect(await allRows()).toHaveLength(0);
    expect(turnstile.verify).not.toHaveBeenCalled();
  });

  it('a whitespace-only honeypot does not count as filled', async () => {
    await postOrder({ ...valid, website: '   ' });
    expect(await allRows()).toHaveLength(1);
  });

  it('CAPTCHA rejected: 400 CAPTCHA_FAILED and nothing saved', async () => {
    vi.mocked(turnstile.verify).mockResolvedValue(false);
    const res = await postOrder(valid);
    expect(res.statusCode).toBe(400);
    expect(errorResponseSchema.parse(res.json()).error.code).toBe('CAPTCHA_FAILED');
    expect(await allRows()).toHaveLength(0);
  });

  it('Cloudflare unreachable: fails closed with 503 and nothing saved', async () => {
    vi.mocked(turnstile.verify).mockRejectedValue(
      new AppError('CAPTCHA_UNAVAILABLE', 'later', 503),
    );
    const res = await postOrder(valid);
    expect(res.statusCode).toBe(503);
    expect(errorResponseSchema.parse(res.json()).error.code).toBe('CAPTCHA_UNAVAILABLE');
    expect(await allRows()).toHaveLength(0);
  });
});

describe('POST /v1/orders rate limit (3 per hour per IP)', () => {
  it('allows 3, then 429 RATE_LIMITED for that IP only', async () => {
    const ip = '198.51.100.21';
    for (let i = 0; i < 3; i++) {
      expect((await postOrder(valid, ip)).statusCode).toBe(201);
    }
    const limited = await postOrder(valid, ip);
    expect(limited.statusCode).toBe(429);
    expect(errorResponseSchema.parse(limited.json()).error.code).toBe('RATE_LIMITED');
    expect(await allRows()).toHaveLength(3); // the 4th was never processed

    expect((await postOrder(valid, '198.51.100.22')).statusCode).toBe(201); // another visitor
  });

  it('honeypot submissions count toward the limit too (so bots cannot hammer it for free)', async () => {
    const ip = '198.51.100.23';
    for (let i = 0; i < 3; i++) await postOrder({ ...valid, website: 'bot' }, ip);
    expect((await postOrder(valid, ip)).statusCode).toBe(429);
  });

  it('has its own allowance: orders and guestbook entries do not use each other up', async () => {
    const ip = '198.51.100.24';
    for (let i = 0; i < 3; i++) await postOrder(valid, ip);
    const entry = await app.inject({
      method: 'POST',
      url: '/v1/guestbook',
      remoteAddress: ip,
      payload: { name: 'Ada', message: 'Hello!', turnstileToken: 'tok' },
    });
    expect(entry.statusCode).toBe(201);
    await db.delete(guestbookEntries);
  });
});

describe('POST /v1/orders: emails', () => {
  const NOTIFY = 'daniel@example.com';
  const FROM = 'Kitchen <orders@example.com>';

  let mailApp: App;
  let mailDb: Db;
  let mailTurnstile: TurnstileVerifier;
  let sent: EmailMessage[];
  let send: ReturnType<typeof vi.fn<EmailSender['send']>>;

  const post = (payload: unknown = valid) =>
    mailApp.inject({
      method: 'POST',
      url: '/v1/orders',
      remoteAddress: freshIp(),
      payload: payload as object,
    });
  const rows = () => mailDb.select().from(orders);

  beforeAll(async () => {
    send = vi.fn<EmailSender['send']>();
    ({
      app: mailApp,
      db: mailDb,
      turnstile: mailTurnstile,
    } = await buildTestApp({
      emails: { send: (message) => send(message) },
      env: { ORDER_NOTIFY_EMAIL: NOTIFY, ORDER_FROM_EMAIL: FROM },
    }));
    await mailApp.ready();
  });
  afterAll(async () => {
    await mailApp.close();
  });
  beforeEach(async () => {
    await mailDb.delete(orders);
    sent = [];
    send.mockReset().mockImplementation(async (message) => {
      sent.push(message);
    });
    vi.mocked(mailTurnstile.verify).mockReset().mockResolvedValue(true);
  });

  it('sends Daniel a notification and the visitor a confirmation, after saving', async () => {
    const res = await post();
    expect(res.statusCode).toBe(201);
    expect(sent).toHaveLength(2);

    const notification = sent.find((m) => m.to === NOTIFY)!;
    expect(notification.from).toBe(FROM);
    expect(notification.replyTo).toBe('ada@example.com');
    expect(notification.subject).toBe('New order from Ada Lovelace: An API or backend');
    const [row] = await rows();
    expect(notification.text).toContain(row!.id); // it carries the saved order's id

    const confirmation = sent.find((m) => m.to === 'ada@example.com')!;
    expect(confirmation.from).toBe(FROM);
    expect(confirmation.replyTo).toBe(NOTIFY);
    expect(confirmation.text).toContain("I'll reply within 24 hours.");
  });

  it('still saves the order and answers 201 when EVERY email fails', async () => {
    send.mockRejectedValue(new Error('Resend is down'));
    const res = await post();
    expect(res.statusCode).toBe(201);
    expect(res.json()).toEqual({ status: 'received' });
    expect(await rows()).toHaveLength(1);
    expect(send).toHaveBeenCalledTimes(2); // both were still tried
  });

  it('a failing notification does not stop the confirmation, and the other way round', async () => {
    send.mockImplementation(async (message) => {
      if (message.to === NOTIFY) throw new Error('notification failed');
      sent.push(message);
    });
    expect((await post()).statusCode).toBe(201);
    expect(sent.map((m) => m.to)).toEqual(['ada@example.com']);

    sent = [];
    send.mockImplementation(async (message) => {
      if (message.to !== NOTIFY) throw new Error('confirmation failed');
      sent.push(message);
    });
    expect((await post()).statusCode).toBe(201);
    expect(sent.map((m) => m.to)).toEqual([NOTIFY]);
    expect(await rows()).toHaveLength(2);
  });

  it('survives a sender that throws before it even returns a promise', async () => {
    send.mockImplementation(() => {
      throw new Error('boom');
    });
    expect((await post()).statusCode).toBe(201);
    expect(await rows()).toHaveLength(1);
  });

  it('sends nothing for a honeypot hit, a failed CAPTCHA or an invalid order', async () => {
    await post({ ...valid, website: 'http://spam.example' });
    vi.mocked(mailTurnstile.verify).mockResolvedValue(false);
    await post();
    vi.mocked(mailTurnstile.verify).mockResolvedValue(true);
    await post({ ...valid, email: 'nope' });
    expect(send).not.toHaveBeenCalled();
    expect(await rows()).toHaveLength(0);
  });

  it('escapes hostile text in the notification HTML', async () => {
    await post({ ...valid, message: '<script>alert(1)</script>' });
    const html = sent.find((m) => m.to === NOTIFY)!.html!;
    expect(html).not.toContain('<script>');
    expect(html).toContain('&lt;script&gt;');
  });

  it('with no email set up (the default test app), orders are saved and nothing is sent', async () => {
    const res = await postOrder(valid);
    expect(res.statusCode).toBe(201);
    expect(send).not.toHaveBeenCalled();
    expect(await allRows()).toHaveLength(1);
  });
});
