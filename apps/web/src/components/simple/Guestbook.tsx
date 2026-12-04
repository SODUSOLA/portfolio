import type { GuestbookPublicEntry } from '@portfolio/shared';
import { GuestbookForm } from '@/components/mobile/GuestbookForm';
import { formatDay } from '@/lib/format';
import { BAND, CONTAINER, HEADING, LIST_BOX, LIST_ROW } from './layout';

/**
 * The guestbook (Simple View amendment §D9): the approved notes in one bordered, striped box, then
 * the form to sign it. A new note waits for approval, so the list only changes once it is given.
 */
export function Guestbook({ entries }: { entries: GuestbookPublicEntry[] }) {
  return (
    <section id="guestbook" aria-labelledby="guestbook-heading" className={BAND}>
      <div className={CONTAINER}>
        <h2 id="guestbook-heading" className={HEADING}>
          Guestbook
        </h2>
        {entries.length === 0 ? (
          <p className="mt-5 text-muted">No notes yet. Be the first to say hi!</p>
        ) : (
          <ul aria-label="Notes" className={LIST_BOX}>
            {entries.map((entry) => (
              <li key={entry.id} className={LIST_ROW}>
                {/* Plain text only: React escapes it, so a visitor's markup never runs. */}
                <p className="whitespace-pre-line wrap-break-word">{entry.message}</p>
                <p className="mt-1 text-sm wrap-break-word text-muted">
                  <span className="font-semibold text-ink">{entry.name}</span> ·{' '}
                  <time dateTime={entry.createdAt} className="whitespace-nowrap">
                    {formatDay(entry.createdAt)}
                  </time>
                </p>
              </li>
            ))}
          </ul>
        )}
        <div className="mt-5 max-w-xl">
          <GuestbookForm look="simple" />
        </div>
      </div>
    </section>
  );
}
