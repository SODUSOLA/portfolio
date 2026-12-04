import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { OrderIngredients } from '@portfolio/shared';
import { createTestDb } from '../test-utils.js';
import { createOrdersRepository, type OrdersRepository } from './orders.repository.js';

const ingredients: OrderIngredients = {
  problem: 'Our invoices are reconciled by hand every month.',
  productKind: 'improve_existing',
  stack: ['typescript_node', 'postgres'],
  timeline: '1_3_months',
};
const order = (name: string, extra: object = {}) => ({
  name,
  email: `${name.toLowerCase()}@example.com`,
  ideaType: 'api_backend' as const,
  ingredients,
  ...extra,
});

let close: () => Promise<void>;
let repository: OrdersRepository;

beforeAll(async () => {
  const testDb = await createTestDb();
  close = testDb.close;
  repository = createOrdersRepository(testDb.db);
});
afterAll(async () => close());

describe('orders repository', () => {
  it('creates an order that starts as "new", and stores the ingredients as given', async () => {
    const row = await repository.create(order('Ada', { message: 'Call me.' }));
    expect(row.status).toBe('new');
    expect(row.message).toBe('Call me.');
    expect(row.ingredients).toEqual(ingredients);
    expect(row.createdAt).toBeInstanceOf(Date);
    expect(row.id).toMatch(/^[0-9a-f]{8}-/);
  });

  it('stores a missing message (undefined or null) as NULL', async () => {
    expect((await repository.create(order('NoMessage'))).message).toBeNull();
    expect((await repository.create(order('Null', { message: null }))).message).toBeNull();
  });

  it('stores text exactly as given, including markup (outputs escape, the database does not)', async () => {
    const row = await repository.create(
      order('Markup', { message: "<b>hi</b>'; drop table x;--" }),
    );
    expect(row.message).toBe("<b>hi</b>'; drop table x;--");
    expect((await repository.listByStatus('new', 500)).some((r) => r.id === row.id)).toBe(true);
  });

  it('lists one status at a time, newest first, within the limit', async () => {
    const first = await repository.create(order('First'));
    const second = await repository.create(order('Second'));
    await repository.updateStatus(first.id, 'closed');

    const closed = await repository.listByStatus('closed', 10);
    expect(closed.map((r) => r.id)).toEqual([first.id]);

    const fresh = await repository.listByStatus('new', 500);
    expect(fresh.some((r) => r.id === first.id)).toBe(false);
    expect(fresh.some((r) => r.id === second.id)).toBe(true);
    // Newest first (ids break ties for orders created in the same instant).
    const times = fresh.map((r) => r.createdAt.getTime());
    expect(times).toEqual([...times].sort((a, b) => b - a));

    expect(await repository.listByStatus('new', 2)).toHaveLength(2);
  });

  it('updates a status and returns the updated row', async () => {
    const row = await repository.create(order('Update'));
    const updated = await repository.updateStatus(row.id, 'replied');
    expect(updated?.status).toBe('replied');
    expect(updated?.name).toBe('Update');
    expect((await repository.listByStatus('replied', 50)).map((r) => r.id)).toContain(row.id);
  });

  it('returns undefined when updating an order that does not exist', async () => {
    expect(
      await repository.updateStatus('00000000-0000-4000-8000-000000000000', 'closed'),
    ).toBeUndefined();
  });
});
