import type { FastifyBaseLogger } from 'fastify';
import type {
  CreateOrderInput,
  CreateOrderResponse,
  OrderAdminEntry,
  OrderStatus,
} from '@portfolio/shared';
import type { Order } from '../db/schema.js';
import type { EmailSender } from '../lib/email.js';
import { AppError } from '../lib/errors.js';
import { buildConfirmationEmail, buildNotificationEmail } from '../lib/order-emails.js';
import type { TurnstileVerifier } from '../lib/turnstile.js';
import type { OrdersRepository } from '../repositories/orders.repository.js';

/** Cap the admin list so a flood of orders can never make one response unbounded. */
const ADMIN_LIST_LIMIT = 200;

// Map a database row to the admin API shape. Dates become ISO strings.
const toAdmin = (row: Order): OrderAdminEntry => ({
  id: row.id,
  name: row.name,
  email: row.email,
  ideaType: row.ideaType,
  ingredients: row.ingredients,
  message: row.message,
  status: row.status,
  createdAt: row.createdAt.toISOString(),
});

/** Everything needed to send the two order emails. Left out = no emails (orders still save). */
export interface OrderMail {
  sender: EmailSender;
  /** The "from" address of both emails. */
  from: string;
  /** Daniel's inbox: gets the notification, and is the reply-to of the visitor's confirmation. */
  notifyTo: string;
  /** Signs the confirmation email. */
  ownerName: string;
}

/**
 * Kitchen order business rules (Amendment 3 §G, §H). Dependencies are passed in, so tests can use
 * a fake CAPTCHA, a fake email sender and an in-memory database. Same shape as the guestbook
 * service.
 */
export function createOrdersService(deps: {
  repository: OrdersRepository;
  turnstile: TurnstileVerifier;
  mail?: OrderMail;
  log: FastifyBaseLogger;
}) {
  const { repository, turnstile, mail, log } = deps;

  /**
   * Send the notification to Daniel and the confirmation to the visitor. The two are independent
   * (one failing never stops the other), and NOTHING in here can throw: by now the order is
   * saved, and a mail problem must never lose it or turn the visitor's request into an error.
   * A failure is logged with the order id (never the visitor's details) so Daniel can follow up
   * from the admin list.
   */
  async function sendEmails(order: Parameters<typeof buildNotificationEmail>[0]): Promise<void> {
    if (!mail) return;
    const attempts = [
      ['notification', () => buildNotificationEmail(order, { from: mail.from, to: mail.notifyTo })],
      [
        'confirmation',
        () =>
          buildConfirmationEmail(order, {
            from: mail.from,
            replyTo: mail.notifyTo,
            ownerName: mail.ownerName,
          }),
      ],
    ] as const;

    await Promise.all(
      attempts.map(async ([kind, build]) => {
        try {
          await mail.sender.send(build());
        } catch (error) {
          log.error(
            {
              orderId: order.id,
              email: kind,
              reason: error instanceof Error ? error.message : 'unknown',
            },
            'Order email failed: follow up manually',
          );
        }
      }),
    );
  }

  return {
    /**
     * Visitor submission. Order of checks matters:
     *  1. Honeypot filled -> it's a bot. Reply exactly like a success but save nothing, so the bot
     *     learns nothing about what gave it away. (Cheapest check first: no network call.)
     *  2. CAPTCHA must verify, or we reject with 400.
     *  3. Save the order as `new`.
     *  4. Send the two emails. Failures are logged, never raised.
     *
     * The reply is only ever "received": the stored record is never sent back.
     */
    async submit(input: CreateOrderInput, context: { ip?: string }): Promise<CreateOrderResponse> {
      if (input.website.trim() !== '') return { status: 'received' };

      const human = await turnstile.verify(input.turnstileToken, context.ip);
      if (!human) {
        throw new AppError('CAPTCHA_FAILED', 'CAPTCHA verification failed. Please try again.', 400);
      }

      // Save FIRST. Whatever happens to the emails below, the order is already safe.
      const order = await repository.create({
        name: input.name,
        email: input.email,
        ideaType: input.ideaType,
        ingredients: {
          problem: input.problem,
          productKind: input.productKind,
          stack: input.stack,
          timeline: input.timeline,
        },
        message: input.message ?? null,
      });

      await sendEmails(order);
      return { status: 'received' };
    },

    /** The admin's list: orders with one status, newest first (the default queue is `new`). */
    async listForAdmin(status: OrderStatus): Promise<OrderAdminEntry[]> {
      const rows = await repository.listByStatus(status, ADMIN_LIST_LIMIT);
      return rows.map(toAdmin);
    },

    /** Mark an order replied, closed (or back to new). 404 when the id doesn't exist. */
    async setStatus(id: string, status: OrderStatus): Promise<OrderAdminEntry> {
      const row = await repository.updateStatus(id, status);
      if (!row) throw new AppError('NOT_FOUND', 'Order not found.', 404);
      return toAdmin(row);
    },
  };
}

export type OrdersService = ReturnType<typeof createOrdersService>;
