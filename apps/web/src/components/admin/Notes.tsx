'use client';

import type { GuestbookAdminEntry, GuestbookStatus } from '@portfolio/shared';
import { listNotes, setNoteStatus } from '@/lib/admin-api';
import { formatDay } from '@/lib/format';
import { Queue, type QueueProps } from './Queue';

type Props = QueueProps<GuestbookAdminEntry, GuestbookStatus>;

const STATUSES: Props['statuses'] = [
  { value: 'pending', label: 'Pending' },
  { value: 'approved', label: 'Approved' },
  { value: 'rejected', label: 'Rejected' },
];

const ACTIONS: Props['actions'] = {
  pending: [
    { to: 'approved', label: 'Approve' },
    { to: 'rejected', label: 'Reject' },
  ],
  approved: [{ to: 'rejected', label: 'Reject' }],
  rejected: [{ to: 'approved', label: 'Approve' }],
};

/** Guestbook moderation: a note shows on the site only once it is approved. */
export function Notes({ adminKey, onRejected }: { adminKey: string; onRejected: () => void }) {
  return (
    <Queue
      adminKey={adminKey}
      onRejected={onRejected}
      title="Guestbook notes"
      noun="note"
      hint="A change can take about a minute to show on the site."
      statuses={STATUSES}
      actions={ACTIONS}
      load={listNotes}
      change={setNoteStatus}
    >
      {(note) => (
        <>
          {/* A visitor's words: plain text only, so any markup in them stays text. */}
          <p className="whitespace-pre-line wrap-break-word">{note.message}</p>
          <p className="mt-1 text-sm wrap-break-word text-muted">
            <span className="font-semibold text-ink">{note.name}</span> ·{' '}
            <time dateTime={note.createdAt} className="whitespace-nowrap">
              {formatDay(note.createdAt)}
            </time>
          </p>
        </>
      )}
    </Queue>
  );
}
