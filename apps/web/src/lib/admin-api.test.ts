import { describe, expect, it, vi } from 'vitest';
import { AdminError, listNotes, listOrders, setNoteStatus, setOrderStatus } from './admin-api';
import { API_URL } from './config';

const KEY = 'a-made-up-admin-key';
const ID = '00000000-0000-4000-8000-000000000001';
const note = {
  id: ID,
  name: 'Ada',
  message: 'Hello',
  createdAt: '2025-02-01T10:00:00.000Z',
  status: 'pending',
};

const answer = (body: unknown, status = 200) =>
  vi.fn<typeof fetch>(async () => new Response(JSON.stringify(body), { status }));

const failure = async (promise: Promise<unknown>) => {
  const error = await promise.then(
    () => undefined,
    (thrown: unknown) => thrown,
  );
  expect(error).toBeInstanceOf(AdminError);
  return error as AdminError;
};

describe('admin calls', () => {
  it('lists one status, with the key in its header and never in the address', async () => {
    const fetchFn = answer([note]);
    expect(await listNotes(KEY, 'pending', fetchFn)).toEqual([note]);
    const [url, init] = fetchFn.mock.calls[0]!;
    expect(url).toBe(`${API_URL}/v1/admin/guestbook?status=pending`);
    expect(String(url)).not.toContain(KEY);
    expect(init).toMatchObject({ method: 'GET', cache: 'no-store' });
    expect(init?.headers).toEqual({ 'x-admin-key': KEY });
  });

  it('changes a status with PATCH and a JSON body', async () => {
    const fetchFn = answer({ ...note, status: 'approved' });
    await setNoteStatus(KEY, ID, 'approved', fetchFn);
    const [url, init] = fetchFn.mock.calls[0]!;
    expect(url).toBe(`${API_URL}/v1/admin/guestbook/${ID}`);
    expect(init).toMatchObject({ method: 'PATCH', body: '{"status":"approved"}' });
    expect(init?.headers).toEqual({ 'x-admin-key': KEY, 'content-type': 'application/json' });
  });

  it('asks for orders at their own addresses', async () => {
    const list = answer([]);
    await listOrders(KEY, 'closed', list);
    expect(list.mock.calls[0]![0]).toBe(`${API_URL}/v1/admin/orders?status=closed`);
    const change = answer({}, 404);
    await failure(setOrderStatus(KEY, ID, 'replied', change));
    expect(change.mock.calls[0]![0]).toBe(`${API_URL}/v1/admin/orders/${ID}`);
  });

  it('marks a refused key, and only that, as rejected', async () => {
    const refused = await failure(listNotes(KEY, 'pending', answer({}, 401)));
    expect(refused).toMatchObject({ rejected: true, message: 'That key was not accepted.' });
    const busy = await failure(listNotes(KEY, 'pending', answer({}, 429)));
    expect(busy.rejected).toBe(false);
    expect(busy.message).toContain('Wait a minute');
  });

  it('never sends a key a header cannot carry', async () => {
    const fetchFn = answer([]);
    expect((await failure(listNotes('clé', 'pending', fetchFn))).rejected).toBe(true);
    expect(fetchFn).not.toHaveBeenCalled();
  });

  it('passes on the API’s words for a request it refused, but not for its own faults', async () => {
    const body = { error: { code: 'NOT_FOUND', message: 'No such entry.' } };
    expect((await failure(listNotes(KEY, 'pending', answer(body, 404)))).message).toBe(
      'No such entry.',
    );
    const fault = { error: { code: 'INTERNAL_ERROR', message: 'relation does not exist' } };
    expect((await failure(listNotes(KEY, 'pending', answer(fault, 500)))).message).toBe(
      'The server could not do that just now. Please try again.',
    );
  });

  it('reports an unreachable server and an unexpected answer', async () => {
    const offline = vi.fn<typeof fetch>(async () => {
      throw new TypeError('fetch failed');
    });
    expect((await failure(listNotes(KEY, 'pending', offline))).message).toContain(
      'Could not reach the server',
    );
    await failure(listNotes(KEY, 'pending', answer([{ id: 1 }])));
  });
});
