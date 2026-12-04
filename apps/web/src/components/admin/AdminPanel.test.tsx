import type { GuestbookAdminEntry, OrderAdminEntry } from '@portfolio/shared';
import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { metadata } from '@/app/admin/page';
import { axeViolations } from '@/test/axe';
import { ADMIN_KEY_STORAGE } from './admin-key';
import { AdminPanel } from './AdminPanel';

const KEY = 'a-made-up-admin-key';
const id = (n: number) => `00000000-0000-4000-8000-00000000000${n}`;

function makeNotes(): GuestbookAdminEntry[] {
  const createdAt = '2025-02-01T10:00:00.000Z';
  return [
    { id: id(1), name: 'Ada', message: 'Lovely <b>site</b>', createdAt, status: 'pending' },
    { id: id(2), name: 'Grace', message: 'Second note', createdAt, status: 'pending' },
    { id: id(3), name: 'Linus', message: 'Already shown', createdAt, status: 'approved' },
  ];
}

function makeOrders(): OrderAdminEntry[] {
  return [
    {
      id: id(7),
      name: 'Visitor',
      email: 'visitor@example.com',
      ideaType: 'web_app',
      ingredients: {
        problem: 'Bookings are kept on paper',
        productKind: 'new_product',
        stack: ['python', 'postgres'],
        timeline: '1_month',
      },
      message: null,
      status: 'new',
      createdAt: '2025-03-02T10:00:00.000Z',
    },
  ];
}

/** A small stand-in for the admin API, holding its rows in memory. */
function fakeApi() {
  const notes = makeNotes();
  const orders = makeOrders();
  const state = { key: KEY, failChanges: false };
  const fetchFn = vi.fn(async (input: string | URL | Request, init?: RequestInit) => {
    const url = new URL(String(input));
    const reply = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status });
    if (new Headers(init?.headers).get('x-admin-key') !== state.key) return reply({}, 401);
    const [, , , kind, rowId] = url.pathname.split('/');
    const rows: { id: string; status: string }[] = kind === 'orders' ? orders : notes;
    if (init?.method !== 'PATCH') {
      return reply(rows.filter((row) => row.status === url.searchParams.get('status')));
    }
    if (state.failChanges) return reply({}, 500);
    const row = rows.find((candidate) => candidate.id === rowId)!;
    row.status = (JSON.parse(String(init.body)) as { status: string }).status;
    return reply(row);
  });
  return { fetchFn, notes, orders, state };
}

let api: ReturnType<typeof fakeApi>;

beforeEach(() => {
  api = fakeApi();
  vi.stubGlobal('fetch', api.fetchFn);
});
afterEach(() => {
  vi.unstubAllGlobals();
  window.sessionStorage.clear();
});

const button = (name: string | RegExp) => screen.getByRole('button', { name });
const rows = (name: string) => within(screen.getByRole('list', { name })).getAllByRole('listitem');

async function enterKey(key: string) {
  fireEvent.change(screen.getByLabelText('Admin key'), { target: { value: key } });
  await act(async () => {
    fireEvent.click(button('Unlock'));
  });
}

async function unlocked() {
  const view = render(<AdminPanel />);
  await enterKey(KEY);
  await screen.findByRole('list', { name: 'Pending notes' });
  return view;
}

describe('the admin page', () => {
  it('is kept out of search engines', () => {
    expect(metadata.robots).toEqual({ index: false, follow: false });
  });

  it('shows nothing but the key form until a key is given', async () => {
    const view = render(<AdminPanel />);
    expect(screen.getByLabelText('Admin key').getAttribute('type')).toBe('password');
    expect(screen.queryByRole('list')).toBeNull();
    expect(api.fetchFn).not.toHaveBeenCalled();
    expect(await axeViolations(view.container)).toEqual([]);

    await enterKey('   ');
    expect(screen.getByRole('alert').textContent).toBe('Enter your admin key.');
    expect(api.fetchFn).not.toHaveBeenCalled();
  });

  it('refuses a wrong key and keeps nothing', async () => {
    render(<AdminPanel />);
    await enterKey('not-the-right-key-at-all');
    expect((await screen.findByRole('alert')).textContent).toBe('That key was not accepted.');
    expect(window.sessionStorage.getItem(ADMIN_KEY_STORAGE)).toBeNull();
  });

  it('keeps an accepted key for this tab only, and forgets it on Lock', async () => {
    await unlocked();
    expect(window.sessionStorage.getItem(ADMIN_KEY_STORAGE)).toBe(KEY);
    expect(JSON.stringify(window.localStorage)).not.toContain(KEY);
    fireEvent.click(button('Lock'));
    expect(window.sessionStorage.getItem(ADMIN_KEY_STORAGE)).toBeNull();
    expect(screen.getByLabelText('Admin key')).toBeTruthy();
    expect(screen.queryByRole('list')).toBeNull();
  });

  it('shows the waiting notes first, a visitor’s markup as plain text', async () => {
    const view = await unlocked();
    expect(button('Pending').getAttribute('aria-pressed')).toBe('true');
    expect(rows('Pending notes')).toHaveLength(2);
    expect(rows('Pending notes')[0]!.textContent).toContain('Lovely <b>site</b>');
    expect(rows('Pending notes')[0]!.querySelector('b')).toBeNull();
    expect(await axeViolations(view.container)).toEqual([]);
  });

  it('approves a note, takes it off the list and says so', async () => {
    await unlocked();
    await act(async () => {
      fireEvent.click(button('Approve: note from Ada'));
    });
    expect(api.notes[0]!.status).toBe('approved');
    expect(rows('Pending notes')).toHaveLength(1);
    expect(screen.getByRole('status').textContent).toBe('Moved the note from Ada to approved.');
    expect(document.activeElement).toBe(screen.getByRole('heading', { name: 'Guestbook notes' }));
  });

  it('rejects an approved note, which takes it off the site', async () => {
    await unlocked();
    fireEvent.click(button('Approved'));
    await screen.findByRole('list', { name: 'Approved notes' });
    expect(screen.queryByRole('button', { name: 'Approve: note from Linus' })).toBeNull();
    await act(async () => {
      fireEvent.click(button('Reject: note from Linus'));
    });
    expect(api.notes[2]!.status).toBe('rejected');
    expect(screen.getByText('Nothing under “Approved”.')).toBeTruthy();
  });

  it('leaves a note where it is when the change fails', async () => {
    await unlocked();
    api.state.failChanges = true;
    await act(async () => {
      fireEvent.click(button('Approve: note from Ada'));
    });
    expect(screen.getByRole('alert').textContent).toContain('could not do that');
    expect(rows('Pending notes')).toHaveLength(2);
  });

  it('fetches again on Refresh', async () => {
    await unlocked();
    api.notes[0]!.status = 'approved';
    fireEvent.click(button('Refresh'));
    await waitFor(() => expect(rows('Pending notes')).toHaveLength(1));
  });

  it('lists orders in plain words and moves them on', async () => {
    const view = await unlocked();
    fireEvent.click(button('Orders'));
    await screen.findByRole('list', { name: 'New orders' });
    const text = rows('New orders')[0]!.textContent;
    for (const part of [
      'A web app',
      'A brand new product',
      'Python, PostgreSQL',
      'Within a month',
    ]) {
      expect(text).toContain(part);
    }
    expect(screen.getByRole('link', { name: 'visitor@example.com' }).getAttribute('href')).toBe(
      'mailto:visitor@example.com',
    );
    expect(await axeViolations(view.container)).toEqual([]);

    await act(async () => {
      fireEvent.click(button('Mark replied: order from Visitor'));
    });
    expect(api.orders[0]!.status).toBe('replied');
    fireEvent.click(button('Replied'));
    await screen.findByRole('list', { name: 'Replied orders' });
    expect(button('Move to new: order from Visitor')).toBeTruthy();
  });

  it('locks itself, with the reason, once the API stops accepting the key', async () => {
    await unlocked();
    api.state.key = 'the-key-has-been-changed';
    await act(async () => {
      fireEvent.click(button('Approve: note from Ada'));
    });
    expect(screen.getByRole('alert').textContent).toContain('no longer accepted');
    expect(window.sessionStorage.getItem(ADMIN_KEY_STORAGE)).toBeNull();
    expect(screen.queryByRole('list')).toBeNull();
  });
});
