import { ORDER_LABELS, type OrderIngredients, type OrderIdeaType } from '@portfolio/shared';
import type { EmailMessage } from './email.js';

/**
 * The two emails an order sends (Amendment 3 §H). Pure functions: an order in, a message out.
 *
 * Visitor text is untrusted. In the plain-text parts it is harmless, but anything that goes into
 * the HTML part is escaped with `escapeHtml`, and the subject (a header) has line breaks
 * removed so a name can never add a header line.
 */

/** What the emails need to know about a saved order. */
export interface OrderForEmail {
  id: string;
  name: string;
  email: string;
  ideaType: OrderIdeaType;
  ingredients: OrderIngredients;
  message: string | null;
  createdAt: Date;
}

export function escapeHtml(value: string): string {
  return value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

/** One line only: any run of whitespace (including line breaks) becomes a single space. */
const oneLine = (value: string) => value.replace(/\s+/g, ' ').trim();

/** The rows both emails show, as readable label/value pairs. */
function describe(order: OrderForEmail): { label: string; value: string }[] {
  const { ingredients } = order;
  const stack =
    ingredients.stack.length > 0
      ? ingredients.stack.map((item) => ORDER_LABELS.stack[item]).join(', ')
      : 'Not chosen';
  return [
    { label: 'Idea', value: ORDER_LABELS.ideaType[order.ideaType] },
    { label: 'Problem', value: ingredients.problem },
    { label: 'Kind of project', value: ORDER_LABELS.productKind[ingredients.productKind] },
    { label: 'Stack', value: stack },
    { label: 'Timeline', value: ORDER_LABELS.timeline[ingredients.timeline] },
    ...(order.message ? [{ label: 'Message', value: order.message }] : []),
  ];
}

/** To Daniel: every field, with the visitor's address as reply-to so "Reply" answers them. */
export function buildNotificationEmail(
  order: OrderForEmail,
  options: { from: string; to: string },
): EmailMessage {
  const rows = describe(order);
  const text = [
    `New order from ${order.name}`,
    '',
    `Order id: ${order.id}`,
    `Received: ${order.createdAt.toISOString()}`,
    `Reply-to: ${order.email} (just hit Reply)`,
    '',
    ...rows.map((row) => `${row.label}: ${row.value}`),
  ].join('\n');

  const htmlRows = [
    { label: 'Name', value: order.name },
    { label: 'Email', value: order.email },
    ...rows,
  ]
    .map(
      (row) =>
        `<tr><th align="left" valign="top" style="padding:4px 12px 4px 0">${escapeHtml(row.label)}</th>` +
        `<td style="padding:4px 0;white-space:pre-wrap">${escapeHtml(row.value)}</td></tr>`,
    )
    .join('');
  const html =
    `<h2>New order from ${escapeHtml(order.name)}</h2>` +
    `<table cellpadding="0" cellspacing="0">${htmlRows}</table>` +
    `<p>Order id: ${escapeHtml(order.id)}<br>Received: ${escapeHtml(order.createdAt.toISOString())}</p>` +
    '<p>Hit Reply to answer the visitor.</p>';

  return {
    from: options.from,
    to: options.to,
    subject: oneLine(`New order from ${order.name}: ${ORDER_LABELS.ideaType[order.ideaType]}`),
    text,
    html,
    replyTo: order.email,
  };
}

/**
 * To the visitor: short and plain text. A reply goes to Daniel's inbox (the "from" address may
 * be a sending-only address).
 *
 * The wording is a placeholder until Daniel gives the final text (Amendment 3 §N).
 */
export function buildConfirmationEmail(
  order: OrderForEmail,
  options: { from: string; replyTo: string; ownerName: string },
): EmailMessage {
  const rows = describe(order);
  const text = [
    `Hi ${order.name},`,
    '',
    'Thanks for your order! Here is what I received:',
    '',
    ...rows.map((row) => `- ${row.label}: ${row.value}`),
    '',
    "I'll reply within 24 hours.",
    '',
    options.ownerName,
  ].join('\n');

  return {
    from: options.from,
    to: order.email,
    subject: 'Order received',
    text,
    replyTo: options.replyTo,
  };
}
