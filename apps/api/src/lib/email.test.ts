import { describe, expect, it, vi } from 'vitest';
import { EmailError, createResendEmailSender } from './email.js';

const message = {
  from: 'Daniel <orders@example.com>',
  to: 'ada@example.com',
  subject: 'Hello',
  text: 'Plain text',
  html: '<p>Rich</p>',
  replyTo: 'daniel@example.com',
};

const ok = () => new Response('{"id":"abc"}', { status: 200 });
// A typed fake `fetch`, so `mock.calls` knows its (url, init) arguments.
const fakeFetch = (respond: () => Response | Promise<Response>) =>
  vi.fn(async (_input: string | URL | Request, _init?: RequestInit) => respond());

describe('createResendEmailSender', () => {
  it("posts to Resend's API with the key and the message in Resend's field names", async () => {
    const fetchFn = fakeFetch(ok);
    await createResendEmailSender({ apiKey: 're_secret', fetchFn }).send(message);

    expect(fetchFn).toHaveBeenCalledTimes(1);
    const [url, init] = fetchFn.mock.calls[0]! as [string, RequestInit];
    expect(url).toBe('https://api.resend.com/emails');
    expect(init.method).toBe('POST');
    expect(init.headers).toMatchObject({
      authorization: 'Bearer re_secret',
      'content-type': 'application/json',
    });
    expect(JSON.parse(init.body as string)).toEqual({
      from: 'Daniel <orders@example.com>',
      to: ['ada@example.com'],
      subject: 'Hello',
      text: 'Plain text',
      html: '<p>Rich</p>',
      reply_to: 'daniel@example.com',
    });
  });

  it('leaves out html and reply_to when the message has none', async () => {
    const fetchFn = fakeFetch(ok);
    const { html: _html, replyTo: _replyTo, ...plain } = message;
    await createResendEmailSender({ apiKey: 'k', fetchFn }).send(plain);
    const body = JSON.parse(fetchFn.mock.calls[0]![1]!.body as string);
    expect('html' in body).toBe(false);
    expect('reply_to' in body).toBe(false);
  });

  it('throws an EmailError with the status when Resend rejects it, without leaking the key', async () => {
    const fetchFn = vi.fn(
      async () => new Response('{"message":"domain not verified"}', { status: 403 }),
    );
    const error = await createResendEmailSender({ apiKey: 're_secret', fetchFn })
      .send(message)
      .catch((e: unknown) => e);
    expect(error).toBeInstanceOf(EmailError);
    expect((error as EmailError).status).toBe(403);
    expect((error as EmailError).message).toContain('403');
    expect((error as EmailError).message).not.toContain('re_secret');
  });

  it('throws an EmailError when Resend cannot be reached', async () => {
    const fetchFn = fakeFetch(() => {
      throw new TypeError('fetch failed');
    });
    const error = await createResendEmailSender({ apiKey: 'k', fetchFn })
      .send(message)
      .catch((e: unknown) => e);
    expect(error).toBeInstanceOf(EmailError);
    expect((error as EmailError).status).toBeUndefined();
  });

  it('gives up after the timeout instead of hanging the request', async () => {
    const fetchFn = vi.fn(
      (_url: unknown, init?: RequestInit) =>
        new Promise<Response>((_resolve, reject) => {
          init?.signal?.addEventListener('abort', () =>
            reject(new DOMException('x', 'TimeoutError')),
          );
        }),
    );
    const error = await createResendEmailSender({
      apiKey: 'k',
      fetchFn: fetchFn as never,
      timeoutMs: 20,
    })
      .send(message)
      .catch((e: unknown) => e);
    expect(error).toBeInstanceOf(EmailError);
  });
});
