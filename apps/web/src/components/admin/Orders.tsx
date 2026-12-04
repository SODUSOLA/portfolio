'use client';

import { ORDER_LABELS, type OrderAdminEntry, type OrderStatus } from '@portfolio/shared';
import { listOrders, setOrderStatus } from '@/lib/admin-api';
import { formatDay } from '@/lib/format';
import { Queue, type QueueProps } from './Queue';

type Props = QueueProps<OrderAdminEntry, OrderStatus>;

const STATUSES: Props['statuses'] = [
  { value: 'new', label: 'New' },
  { value: 'replied', label: 'Replied' },
  { value: 'closed', label: 'Closed' },
];

const ACTIONS: Props['actions'] = {
  new: [
    { to: 'replied', label: 'Mark replied' },
    { to: 'closed', label: 'Close' },
  ],
  replied: [
    { to: 'closed', label: 'Close' },
    { to: 'new', label: 'Move to new' },
  ],
  closed: [{ to: 'new', label: 'Reopen' }],
};

/** What the visitor chose and wrote, in the order they would be read. */
function details({ ideaType, ingredients, message }: OrderAdminEntry): [string, string][] {
  const stack = ingredients.stack.map((item) => ORDER_LABELS.stack[item]).join(', ');
  const rows: [string, string][] = [
    ['Idea', ORDER_LABELS.ideaType[ideaType]],
    ['Kind', ORDER_LABELS.productKind[ingredients.productKind]],
    ['Problem', ingredients.problem],
    ['Stack', stack || 'Not given'],
    ['When', ORDER_LABELS.timeline[ingredients.timeline]],
  ];
  if (message) rows.push(['Message', message]);
  return rows;
}

/** The Kitchen's order tickets. Replying happens in your own email; this keeps track of it. */
export function Orders({ adminKey, onRejected }: { adminKey: string; onRejected: () => void }) {
  return (
    <Queue
      adminKey={adminKey}
      onRejected={onRejected}
      title="Orders"
      noun="order"
      hint="The email address opens your own mail app. Nothing is sent from this page."
      statuses={STATUSES}
      actions={ACTIONS}
      load={listOrders}
      change={setOrderStatus}
    >
      {(order) => (
        <>
          <p className="wrap-break-word">
            <span className="font-semibold">{order.name}</span> ·{' '}
            <a href={`mailto:${order.email}`} className="text-accent underline underline-offset-4">
              {order.email}
            </a>{' '}
            ·{' '}
            <time dateTime={order.createdAt} className="whitespace-nowrap text-muted">
              {formatDay(order.createdAt)}
            </time>
          </p>
          <dl className="mt-2 grid grid-cols-[auto_1fr] gap-x-4 gap-y-1 text-sm">
            {details(order).map(([term, value]) => (
              <div key={term} className="contents">
                <dt className="text-muted">{term}</dt>
                <dd className="whitespace-pre-line wrap-break-word">{value}</dd>
              </div>
            ))}
          </dl>
        </>
      )}
    </Queue>
  );
}
