'use client';

import { GUESTBOOK_MESSAGE_MAX, GUESTBOOK_NAME_MAX } from '@portfolio/shared';
import { useCallback, useState, type FormEvent } from 'react';
import { useTheme } from '@/components/theme/theme';
import { SubmitError, postGuestbookEntry } from '@/lib/api-client';
import { DEV_TOKEN, TURNSTILE_ENABLED, Turnstile } from './Turnstile';

type Status = 'idle' | 'sending' | 'sent' | 'error';

/**
 * The two places the form appears: on the canvas as a paper card, and in the simple view's plain
 * ruled style. Fields and behaviour are the same; only the dressing differs.
 */
const LOOKS = {
  card: {
    form: 'card space-y-4 p-4',
    heading: 'text-xl font-bold',
    label: 'block font-semibold',
    field:
      'mt-1 w-full rounded-lg border-2 border-shadow-ink bg-page px-3 py-2 text-ink placeholder:text-muted',
    error: 'font-semibold text-accent',
    button: 'card bg-accent px-5 py-2 font-bold text-accent-ink disabled:opacity-60',
    sent: 'card bg-sticker-mint p-4 font-semibold text-sticker-ink',
  },
  simple: {
    form: 'space-y-4 rounded-md border border-card-line bg-surface p-3 sm:p-4',
    heading: 'text-xl leading-tight font-medium',
    label: 'block',
    field: 'mt-1 w-full rounded-md border border-field-line bg-surface px-3 py-1.5 text-ink',
    error: 'text-danger',
    button:
      'rounded-md bg-accent px-4 py-2 text-accent-ink enabled:hover:brightness-90 disabled:opacity-60',
    sent: 'rounded-md border border-callout-line bg-callout p-4 text-callout-ink',
  },
} as const;

export function GuestbookForm({
  submit = postGuestbookEntry,
  look = 'card',
}: {
  submit?: typeof postGuestbookEntry;
  look?: keyof typeof LOOKS;
}) {
  const styles = LOOKS[look];
  const [theme] = useTheme();
  const [name, setName] = useState('');
  const [message, setMessage] = useState('');
  const [website, setWebsite] = useState(''); // honeypot: real visitors never see or fill it
  const [token, setToken] = useState<string | null>(null);
  const [resetKey, setResetKey] = useState(0);
  const [status, setStatus] = useState<Status>('idle');
  const [error, setError] = useState('');

  const onToken = useCallback((next: string | null) => setToken(next), []);
  const turnstileToken = TURNSTILE_ENABLED ? token : DEV_TOKEN;

  async function onSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!turnstileToken || status === 'sending') return;
    setStatus('sending');
    setError('');
    try {
      await submit({ name, message, website, turnstileToken });
      setStatus('sent');
      setName('');
      setMessage('');
    } catch (caught) {
      setStatus('error');
      setError(
        caught instanceof SubmitError ? caught.message : 'Something went wrong. Please try again.',
      );
    } finally {
      // A Turnstile token can be used once, so always get a fresh one.
      setToken(null);
      setResetKey((key) => key + 1);
    }
  }

  if (status === 'sent') {
    return (
      <p role="status" className={styles.sent}>
        Thank you! Your note will appear here once I have approved it.
      </p>
    );
  }

  return (
    <form onSubmit={onSubmit} className={styles.form}>
      <h3 className={styles.heading}>Leave a note</h3>

      <label className={styles.label}>
        Your name
        <input
          name="name"
          required
          maxLength={GUESTBOOK_NAME_MAX}
          autoComplete="name"
          value={name}
          onChange={(event) => setName(event.target.value)}
          className={styles.field}
        />
      </label>

      <label className={styles.label}>
        Message
        <textarea
          name="message"
          required
          rows={3}
          maxLength={GUESTBOOK_MESSAGE_MAX}
          value={message}
          onChange={(event) => setMessage(event.target.value)}
          className={styles.field}
        />
        <span className="text-sm font-normal text-muted">
          {message.length}/{GUESTBOOK_MESSAGE_MAX}
        </span>
      </label>

      {/* Honeypot (spec §10): hidden from people AND from assistive tech, but bots fill every input. */}
      <div aria-hidden="true" className="absolute -left-[9999px] h-0 w-0 overflow-hidden">
        <label>
          Leave this field empty
          <input
            name="website"
            tabIndex={-1}
            autoComplete="off"
            value={website}
            onChange={(event) => setWebsite(event.target.value)}
          />
        </label>
      </div>

      {/* The simple view's CAPTCHA follows a theme chosen on the page, not only the system's. */}
      <Turnstile
        onToken={onToken}
        resetKey={resetKey}
        theme={look === 'simple' && theme !== 'system' ? theme : 'auto'}
      />

      {status === 'error' && (
        <p role="alert" className={styles.error}>
          {error}
        </p>
      )}

      <button
        type="submit"
        disabled={!turnstileToken || status === 'sending'}
        className={styles.button}
      >
        {status === 'sending' ? 'Sending…' : 'Sign the guestbook'}
      </button>
    </form>
  );
}
