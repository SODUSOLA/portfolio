/**
 * Sending email (Amendment 3 §H), behind a small interface so the rest of the API never knows
 * which provider is used and tests can swap in a fake (or one that throws).
 */
export interface EmailMessage {
  /** `me@domain.com` or `Name <me@domain.com>`. */
  from: string;
  to: string;
  subject: string;
  /** Always sent. Plain text is the version every mail app can show. */
  text: string;
  /** Optional rich version. Any visitor-supplied value in it must already be escaped. */
  html?: string;
  /** Where a reply goes (a visitor's address, or Daniel's inbox). */
  replyTo?: string;
}

export interface EmailSender {
  /** Resolves when the provider accepted the message; throws `EmailError` when it did not. */
  send(message: EmailMessage): Promise<void>;
}

/** A send that failed. The message is safe to log: it never includes the API key or the body. */
export class EmailError extends Error {
  constructor(
    message: string,
    public readonly status?: number,
  ) {
    super(message);
    this.name = 'EmailError';
  }
}

const RESEND_URL = 'https://api.resend.com/emails';

/**
 * Resend's HTTP API with plain `fetch` (no SDK), like the Turnstile and Medium clients: one
 * request, a timeout, and nothing to keep up to date.
 */
export function createResendEmailSender(options: {
  apiKey: string;
  /** Injectable for tests; defaults to the global `fetch`. */
  fetchFn?: typeof fetch;
  timeoutMs?: number;
}): EmailSender {
  const fetchFn = options.fetchFn ?? fetch;
  const timeoutMs = options.timeoutMs ?? 5_000;

  return {
    async send(message) {
      let response: Response;
      try {
        response = await fetchFn(RESEND_URL, {
          method: 'POST',
          headers: {
            authorization: `Bearer ${options.apiKey}`,
            'content-type': 'application/json',
          },
          body: JSON.stringify({
            from: message.from,
            to: [message.to],
            subject: message.subject,
            text: message.text,
            ...(message.html ? { html: message.html } : {}),
            ...(message.replyTo ? { reply_to: message.replyTo } : {}),
          }),
          signal: AbortSignal.timeout(timeoutMs),
        });
      } catch {
        throw new EmailError('Resend could not be reached (network error or timeout)');
      }
      if (!response.ok) {
        throw new EmailError(
          `Resend rejected the email (HTTP ${response.status})`,
          response.status,
        );
      }
    },
  };
}
