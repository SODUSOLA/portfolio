import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { SubmitError, type postGuestbookEntry } from '@/lib/api-client';
import { GuestbookForm } from './GuestbookForm';

function fill(name = 'Ada', message = 'Hello!') {
  fireEvent.change(screen.getByLabelText('Your name'), { target: { value: name } });
  fireEvent.change(screen.getByLabelText(/Message/), { target: { value: message } });
}

describe('GuestbookForm', () => {
  it('submits name, message, an empty honeypot and a token, then thanks the visitor', async () => {
    const submit = vi.fn<typeof postGuestbookEntry>(async () => {});
    render(<GuestbookForm submit={submit} />);
    fill();
    fireEvent.click(screen.getByRole('button', { name: 'Sign the guestbook' }));

    await waitFor(() => expect(screen.getByRole('status')).toBeTruthy());
    expect(submit).toHaveBeenCalledWith({
      name: 'Ada',
      message: 'Hello!',
      website: '',
      turnstileToken: 'dev-no-captcha', // no site key in tests
    });
    expect(screen.getByRole('status').textContent).toMatch(/once I have approved/);
  });

  it('shows the error and keeps what was typed when submitting fails', async () => {
    const submit = vi.fn<typeof postGuestbookEntry>(async () => {
      throw new SubmitError('CAPTCHA verification failed.');
    });
    render(<GuestbookForm submit={submit} />);
    fill('Ada', 'Keep me');
    fireEvent.click(screen.getByRole('button', { name: 'Sign the guestbook' }));

    expect((await screen.findByRole('alert')).textContent).toBe('CAPTCHA verification failed.');
    expect((screen.getByLabelText(/Message/) as HTMLTextAreaElement).value).toBe('Keep me');
  });

  it('falls back to a generic message for unexpected errors', async () => {
    const submit = vi.fn<typeof postGuestbookEntry>(async () => {
      throw new Error('boom');
    });
    render(<GuestbookForm submit={submit} />);
    fill();
    fireEvent.click(screen.getByRole('button', { name: 'Sign the guestbook' }));
    expect((await screen.findByRole('alert')).textContent).toMatch(/Something went wrong/);
  });

  it('the honeypot is hidden from people and assistive tech and not tabbable', () => {
    render(<GuestbookForm submit={vi.fn<typeof postGuestbookEntry>()} />);
    const honeypot = document.querySelector('input[name="website"]') as HTMLInputElement;
    expect(honeypot.tabIndex).toBe(-1);
    expect(honeypot.closest('[aria-hidden="true"]')).not.toBeNull();
    expect(honeypot.value).toBe('');
  });

  it('forwards a filled honeypot so the API can discard the bot', async () => {
    const submit = vi.fn<typeof postGuestbookEntry>(async () => {});
    render(<GuestbookForm submit={submit} />);
    fill();
    fireEvent.change(document.querySelector('input[name="website"]')!, {
      target: { value: 'http://spam.example' },
    });
    fireEvent.click(screen.getByRole('button', { name: 'Sign the guestbook' }));
    await waitFor(() => expect(submit).toHaveBeenCalled());
    expect(submit.mock.calls[0]![0]).toMatchObject({ website: 'http://spam.example' });
  });

  it('keeps its paper card dressing unless the simple look is asked for', () => {
    const submit = vi.fn<typeof postGuestbookEntry>();
    const card = render(<GuestbookForm submit={submit} />);
    expect(card.container.querySelector('form')!.classList.contains('card')).toBe(true);
    card.unmount();

    const { container } = render(<GuestbookForm submit={submit} look="simple" />);
    expect(container.querySelector('.card')).toBeNull();
    expect(container.querySelector('input[name="website"]')).not.toBeNull();
    expect(screen.getByLabelText('Your name').className).toContain('border-field-line');
  });

  it('behaves the same in the simple look', async () => {
    const submit = vi.fn<typeof postGuestbookEntry>(async () => {});
    render(<GuestbookForm submit={submit} look="simple" />);
    fill();
    fireEvent.click(screen.getByRole('button', { name: 'Sign the guestbook' }));
    expect((await screen.findByRole('status')).textContent).toMatch(/once I have approved/);
    expect(submit).toHaveBeenCalledWith({
      name: 'Ada',
      message: 'Hello!',
      website: '',
      turnstileToken: 'dev-no-captcha',
    });
  });

  it('enforces the length limits in the inputs and shows a counter', () => {
    render(<GuestbookForm submit={vi.fn<typeof postGuestbookEntry>()} />);
    expect((screen.getByLabelText('Your name') as HTMLInputElement).maxLength).toBe(40);
    const message = screen.getByLabelText(/Message/) as HTMLTextAreaElement;
    expect(message.maxLength).toBe(280);
    fireEvent.change(message, { target: { value: 'abc' } });
    expect(screen.getByText('3/280')).toBeTruthy();
  });
});
