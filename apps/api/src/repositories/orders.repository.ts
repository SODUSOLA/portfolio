import { desc, eq } from 'drizzle-orm';
import type { OrderIdeaType, OrderIngredients, OrderStatus } from '@portfolio/shared';
import type { Db } from '../db/client.js';
import { orders, type Order } from '../db/schema.js';

/**
 * Repository = the only place that talks to the database for order tickets. Same layering as the
 * guestbook: it returns plain rows and holds no business rules (those live in the service).
 * Every query is parameterised, so visitor text can never become SQL.
 */

/** What a new order needs. `status` and `id` are not here: the database sets them. */
export interface NewOrderInput {
  name: string;
  email: string;
  ideaType: OrderIdeaType;
  ingredients: OrderIngredients;
  /** Optional free text. `undefined` and `null` are both stored as NULL. */
  message?: string | null;
}

export function createOrdersRepository(db: Db) {
  return {
    /**
     * Orders with one status, newest first. Served by the (status, created_at) index, which is
     * what the admin's "new orders" queue uses.
     */
    async listByStatus(status: OrderStatus, limit: number): Promise<Order[]> {
      return (
        db
          .select()
          .from(orders)
          .where(eq(orders.status, status))
          // `id` is a tiebreaker so two orders created in the same instant keep a stable order.
          .orderBy(desc(orders.createdAt), desc(orders.id))
          .limit(limit)
      );
    },

    /** New orders always start as `new` (the column default), never chosen by the caller. */
    async create(input: NewOrderInput): Promise<Order> {
      const [row] = await db
        .insert(orders)
        .values({ ...input, message: input.message ?? null })
        .returning();
      if (!row) throw new Error('Insert returned no row');
      return row;
    },

    /** Returns the updated row, or `undefined` when no order has that id. */
    async updateStatus(id: string, status: OrderStatus): Promise<Order | undefined> {
      const [row] = await db.update(orders).set({ status }).where(eq(orders.id, id)).returning();
      return row;
    },
  };
}

export type OrdersRepository = ReturnType<typeof createOrdersRepository>;
