import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { SubmitError, type postOrder } from '@/lib/api-client';
import { OrderTicket } from './OrderTicket';

type Submit = typeof postOrder;

const name = () => screen.getByLabelText('Your name') as HTMLInputElement;
const email = () => screen.getByLabelText('Your email') as HTMLInputElement;
const problem = () => screen.getByLabelText('What problem are you solving?') as HTMLTextAreaElement;
const pick = (label: string) => fireEvent.click(screen.getByLabelText(label));
const placeOrder = () => screen.getByRole('button', { name: /Place order|Sending/ });

function fillValid() {
  fireEvent.change(name(), { target: { value: 'Ada Lovelace' } });
  fireEvent.change(email(), { target: { value: 'ada@example.com' } });
  pick('An API or backend');
  fireEvent.change(problem(), { target: { value: 'Our invoices are reconciled by hand.' } });
  pick('Improving something that already exists');
  pick('TypeScript / Node.js');
  pick('In one to three months');
}

describe('<OrderTicket> form', () => {
  it('gives every control a label and groups the choices', () => {
    render(<OrderTicket variant="simple" submit={vi.fn<Submit>()} />);
    for (const label of [
      'Your name',
      'Your email',
      'What problem are you solving?',
      /Anything else/,
    ]) {
      expect(screen.getByLabelText(label)).toBeTruthy();
    }
    for (const legend of [
      'What are you cooking up?',
      'What kind of project is it?',
      /Any stack in mind/,
      'When do you need it?',
    ]) {
      expect(screen.getByRole('group', { name: legend })).toBeTruthy();
    }
    // Choices are native radios/checkboxes, so they work with a keyboard and a screen reader.
    expect(screen.getAllByRole('radio')).toHaveLength(4 + 4 + 4);
    expect(screen.getAllByRole('checkbox')).toHaveLength(6);
  });

  it('offers the choices in plain words, not codes', () => {
    render(<OrderTicket variant="simple" submit={vi.fn<Submit>()} />);
    expect(screen.getByLabelText('A web app')).toBeTruthy();
    expect(screen.getByLabelText('Not sure yet')).toBeTruthy();
    expect(screen.getByLabelText('As soon as possible')).toBeTruthy();
    expect(document.body.textContent).not.toMatch(
      /web_app|api_backend|improve_existing|1_3_months/,
    );
  });

  it('radios in a group share one name (so arrow keys move between them)', () => {
    render(<OrderTicket variant="simple" submit={vi.fn<Submit>()} />);
    const idea = within(
      screen.getByRole('group', { name: 'What are you cooking up?' }),
    ).getAllByRole('radio') as HTMLInputElement[];
    expect(new Set(idea.map((radio) => radio.name)).size).toBe(1);
  });

  it('shows the 24-hour promise next to the submit button', () => {
    render(<OrderTicket variant="simple" submit={vi.fn<Submit>()} />);
    expect(placeOrder().getAttribute('aria-describedby')).toBeTruthy();
    const promise = document.getElementById(placeOrder().getAttribute('aria-describedby')!)!;
    expect(promise.textContent).toBe("I'll reply within 24 hours.");
  });

  it('hides the honeypot from people and assistive tech, and keeps it out of the tab order', () => {
    render(<OrderTicket variant="simple" submit={vi.fn<Submit>()} />);
    const honeypot = document.querySelector('input[name="website"]') as HTMLInputElement;
    expect(honeypot.tabIndex).toBe(-1);
    expect(honeypot.closest('[aria-hidden="true"]')).not.toBeNull();
  });
});

describe('<OrderTicket> validation', () => {
  it('sending an empty form shows every problem inline, sends nothing, and focuses the first', () => {
    const submit = vi.fn<Submit>();
    render(<OrderTicket variant="simple" submit={submit} />);
    fireEvent.click(placeOrder());

    expect(submit).not.toHaveBeenCalled();
    expect(document.activeElement).toBe(name());
    expect(screen.getAllByText('Required')).toHaveLength(3);
    expect(screen.getAllByText('Pick one')).toHaveLength(3);
  });

  it('ties each error to its field with aria-describedby and marks it invalid', () => {
    render(<OrderTicket variant="simple" submit={vi.fn<Submit>()} />);
    fireEvent.click(placeOrder());

    for (const field of [name(), email(), problem()]) {
      expect(field.getAttribute('aria-invalid')).toBe('true');
      const error = document.getElementById(field.getAttribute('aria-describedby')!);
      expect(error?.textContent).toBe('Required');
    }
    const ideas = screen.getByRole('group', { name: 'What are you cooking up?' });
    expect(document.getElementById(ideas.getAttribute('aria-describedby')!)?.textContent).toBe(
      'Pick one',
    );
  });

  it('focuses the first choice group when only a choice is missing', () => {
    render(<OrderTicket variant="simple" submit={vi.fn<Submit>()} />);
    fireEvent.change(name(), { target: { value: 'Ada' } });
    fireEvent.change(email(), { target: { value: 'ada@example.com' } });
    fireEvent.change(problem(), { target: { value: 'A long enough problem.' } });
    fireEvent.click(placeOrder());
    expect(document.activeElement).toBe(screen.getByLabelText('A web app'));
  });

  it('shows a field error after leaving it, before the form is sent, and clears it when fixed', () => {
    render(<OrderTicket variant="simple" submit={vi.fn<Submit>()} />);
    expect(screen.queryByText('Enter a valid email address')).toBeNull(); // nothing yet
    fireEvent.change(email(), { target: { value: 'nope' } });
    expect(screen.queryByText('Enter a valid email address')).toBeNull(); // still typing
    fireEvent.blur(email());
    expect(screen.getByText('Enter a valid email address')).toBeTruthy();
    fireEvent.change(email(), { target: { value: 'ada@example.com' } });
    expect(screen.queryByText('Enter a valid email address')).toBeNull();
    expect(email().getAttribute('aria-invalid')).toBeNull();
  });

  it('uses the API limits: a short problem is explained in words', () => {
    render(<OrderTicket variant="simple" submit={vi.fn<Submit>()} />);
    fireEvent.change(problem(), { target: { value: 'too short' } });
    fireEvent.blur(problem());
    expect(screen.getByText('Must be at least 10 characters')).toBeTruthy();
    expect(screen.getByText('9/300')).toBeTruthy();
  });

  it('"No preference" stands alone: picking it clears the stacks and the other way round', () => {
    render(<OrderTicket variant="simple" submit={vi.fn<Submit>()} />);
    pick('Python');
    pick('Java');
    expect((screen.getByLabelText('Python') as HTMLInputElement).checked).toBe(true);
    pick('No preference');
    expect((screen.getByLabelText('Python') as HTMLInputElement).checked).toBe(false);
    expect((screen.getByLabelText('No preference') as HTMLInputElement).checked).toBe(true);
    pick('Java');
    expect((screen.getByLabelText('No preference') as HTMLInputElement).checked).toBe(false);
  });
});

describe('<OrderTicket> your order summary', () => {
  it('starts with placeholders and fills in as the visitor chooses', () => {
    render(<OrderTicket variant="simple" submit={vi.fn<Submit>()} />);
    const ticket = screen.getByRole('heading', { name: 'Your order' }).closest('section')!;
    expect(within(ticket).getAllByText('Not picked yet').length).toBeGreaterThan(0);

    pick('A web app');
    pick('Within a month');
    pick('Python');
    fireEvent.change(problem(), { target: { value: 'Book tables online.' } });
    expect(within(ticket).getByText('A web app')).toBeTruthy();
    expect(within(ticket).getByText('Within a month')).toBeTruthy();
    expect(within(ticket).getByText('Python')).toBeTruthy();
    expect(within(ticket).getByText('Book tables online.')).toBeTruthy();
  });
});

describe('<OrderTicket> sending', () => {
  it('sends the cleaned order with a token and the empty honeypot, then announces it', async () => {
    const submit = vi.fn<Submit>(async () => {});
    render(<OrderTicket variant="simple" submit={submit} />);
    fillValid();
    fireEvent.change(name(), { target: { value: '  Ada Lovelace  ' } });
    fireEvent.click(placeOrder());

    await waitFor(() => expect(submit).toHaveBeenCalledTimes(1));
    expect(submit).toHaveBeenCalledWith({
      name: 'Ada Lovelace',
      email: 'ada@example.com',
      ideaType: 'api_backend',
      problem: 'Our invoices are reconciled by hand.',
      productKind: 'improve_existing',
      stack: ['typescript_node'],
      timeline: '1_3_months',
      website: '',
      turnstileToken: 'dev-no-captcha', // no site key in tests
    });
    // message was left blank, so nothing is sent for it (JSON drops an undefined value).
    expect(submit.mock.calls[0]![0].message).toBeUndefined();

    const live = await screen.findByTestId('order-status');
    await waitFor(() =>
      expect(live.textContent).toBe("Order received. I'll reply within 24 hours."),
    );
    expect(live.getAttribute('aria-live')).toBe('polite');
    expect(screen.queryByRole('button', { name: 'Place order' })).toBeNull(); // form is replaced
  });

  it('forwards a filled honeypot so the API can discard the bot', async () => {
    const submit = vi.fn<Submit>(async () => {});
    render(<OrderTicket variant="simple" submit={submit} />);
    fillValid();
    fireEvent.change(document.querySelector('input[name="website"]')!, {
      target: { value: 'http://spam.example' },
    });
    fireEvent.click(placeOrder());
    await waitFor(() => expect(submit).toHaveBeenCalled());
    expect(submit.mock.calls[0]![0].website).toBe('http://spam.example');
  });

  it('disables the button while sending, so it cannot be sent twice', async () => {
    let finish!: () => void;
    const submit = vi.fn<Submit>(() => new Promise<void>((resolve) => (finish = resolve)));
    render(<OrderTicket variant="simple" submit={submit} />);
    fillValid();
    fireEvent.click(placeOrder());

    await waitFor(() => expect((placeOrder() as HTMLButtonElement).disabled).toBe(true));
    expect(placeOrder().textContent).toBe('Sending…');
    fireEvent.submit(placeOrder().closest('form')!); // even a keyboard submit is ignored
    expect(submit).toHaveBeenCalledTimes(1);

    await act(async () => finish());
    expect(await screen.findByText(/Order received/)).toBeTruthy();
  });

  it('shows a retryable error and KEEPS what was typed when sending fails', async () => {
    const submit = vi
      .fn<Submit>()
      .mockRejectedValueOnce(
        new SubmitError('Could not reach the server. Check your connection and try again.'),
      )
      .mockResolvedValueOnce(undefined);
    render(<OrderTicket variant="simple" submit={submit} />);
    fillValid();
    fireEvent.click(placeOrder());

    const alert = await screen.findByRole('alert');
    expect(alert.textContent).toMatch(/Could not reach the server/);
    expect(name().value).toBe('Ada Lovelace');
    expect(problem().value).toBe('Our invoices are reconciled by hand.');
    expect((screen.getByLabelText('An API or backend') as HTMLInputElement).checked).toBe(true);
    expect((placeOrder() as HTMLButtonElement).disabled).toBe(false);

    // "Place order" is the retry.
    fireEvent.click(placeOrder());
    expect(await screen.findByText(/Order received/)).toBeTruthy();
    expect(submit).toHaveBeenCalledTimes(2);
  });

  it('falls back to a generic message for unexpected errors', async () => {
    const submit = vi.fn<Submit>(async () => {
      throw new Error('boom');
    });
    render(<OrderTicket variant="simple" submit={submit} />);
    fillValid();
    fireEvent.click(placeOrder());
    expect((await screen.findByRole('alert')).textContent).toMatch(/Something went wrong/);
  });
});

describe('<OrderTicket> avatar slot', () => {
  const states: string[] = [];
  const renderAvatar = (state: string) => {
    states.push(state);
    return <p data-testid="avatar">{state}</p>;
  };
  const avatar = () => screen.getByTestId('avatar').textContent;

  it('is idle at first, chopping while filling in, stirring while sending, serving once received', async () => {
    let finish!: () => void;
    const submit = vi.fn<Submit>(() => new Promise<void>((resolve) => (finish = resolve)));
    render(<OrderTicket variant="simple" submit={submit} renderAvatar={renderAvatar} />);
    expect(avatar()).toBe('idle');

    fireEvent.change(name(), { target: { value: 'A' } });
    expect(avatar()).toBe('chopping');

    fillValid();
    fireEvent.click(placeOrder());
    await waitFor(() => expect(avatar()).toBe('stirring'));

    await act(async () => finish());
    await waitFor(() => expect(avatar()).toBe('serving'));
  });

  it('goes back to chopping after a failed send', async () => {
    const submit = vi.fn<Submit>(async () => {
      throw new SubmitError('nope');
    });
    render(<OrderTicket variant="simple" submit={submit} renderAvatar={renderAvatar} />);
    fillValid();
    fireEvent.click(placeOrder());
    await screen.findByRole('alert');
    expect(avatar()).toBe('chopping');
  });

  it('exposes the state on the root for styling, and renders nothing extra without a slot', () => {
    const { container } = render(<OrderTicket variant="simple" submit={vi.fn<Submit>()} />);
    expect(container.querySelector('[data-avatar-state]')?.getAttribute('data-avatar-state')).toBe(
      'idle',
    );
    expect(screen.queryByTestId('avatar')).toBeNull();
  });
});

describe('<OrderTicket> on the canvas', () => {
  it('is marked so typing never drags the frame, pans the board or flies the camera', () => {
    const { container } = render(<OrderTicket variant="canvas" submit={vi.fn<Submit>()} />);
    const root = container.firstElementChild!;
    expect(root.hasAttribute('data-no-zoom')).toBe(true);
    for (const cls of ['nodrag', 'nopan', 'nowheel'])
      expect(root.classList.contains(cls)).toBe(true);
  });

  it('does not carry those marks in the simple view', () => {
    const { container } = render(<OrderTicket variant="simple" submit={vi.fn<Submit>()} />);
    expect(container.firstElementChild!.hasAttribute('data-no-zoom')).toBe(false);
  });
});
