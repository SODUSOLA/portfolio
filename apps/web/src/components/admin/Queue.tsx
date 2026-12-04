'use client';

import { useEffect, useId, useRef, useState, type ReactNode } from 'react';
import { LIST_BOX, LIST_ROW } from '@/components/simple/layout';
import { ADMIN_LIST_LIMIT, AdminError } from '@/lib/admin-api';
import { CHOICE, PRIMARY, SECONDARY } from './styles';

export interface Action<S extends string> {
  to: S;
  label: string;
}

export interface QueueProps<T extends { id: string; name: string }, S extends string> {
  adminKey: string;
  title: string;
  /** What one item is called, in the button names and announcements: "note", "order". */
  noun: string;
  /** The statuses to switch between; the first is shown to begin with. */
  statuses: readonly [{ value: S; label: string }, ...{ value: S; label: string }[]];
  /** What can be done to an item that has this status. The first is drawn as the main button. */
  actions: Record<S, Action<S>[]>;
  /** Both must be stable functions, or the list reloads on every render. */
  load: (key: string, status: S) => Promise<T[]>;
  change: (key: string, id: string, status: S) => Promise<T>;
  children: (item: T) => ReactNode;
  hint?: string;
  /** The API refused the key: the page should lock itself. */
  onRejected: () => void;
}

const message = (error: unknown) =>
  error instanceof AdminError ? error.message : 'Something went wrong. Please try again.';

/**
 * One moderation queue: pick a status, see what has it, move items on. An item leaves the list
 * once the API confirms its new status, never before.
 */
export function Queue<T extends { id: string; name: string }, S extends string>({
  adminKey,
  title,
  noun,
  statuses,
  actions,
  load,
  change,
  children,
  hint,
  onRejected,
}: QueueProps<T, S>) {
  const [status, setStatus] = useState<S>(statuses[0].value);
  const [round, setRound] = useState(0);
  // The answer remembers which question it answers, so a late reply for another status is ignored.
  const question = `${status}:${round}`;
  const [answer, setAnswer] = useState<{ question: string; items?: T[]; error?: string }>();
  const [busy, setBusy] = useState<string>();
  const [failure, setFailure] = useState<string>();
  const [done, setDone] = useState('');
  const heading = useRef<HTMLHeadingElement>(null);
  const headingId = useId();

  useEffect(() => {
    let stale = false;
    load(adminKey, status).then(
      (items) => {
        if (!stale) setAnswer({ question, items });
      },
      (error: unknown) => {
        if (stale) return;
        if (error instanceof AdminError && error.rejected) onRejected();
        else setAnswer({ question, error: message(error) });
      },
    );
    return () => {
      stale = true;
    };
  }, [adminKey, status, question, load, onRejected]);

  const current = answer?.question === question ? answer : undefined;
  const label = statuses.find((choice) => choice.value === status)!.label;

  function show(next: S) {
    setStatus(next);
    setRound((value) => value + 1);
    setFailure(undefined);
    setDone('');
  }

  async function move(item: T, action: Action<S>) {
    if (busy) return;
    setBusy(item.id);
    setFailure(undefined);
    setDone('');
    try {
      await change(adminKey, item.id, action.to);
      setAnswer((was) =>
        was?.items ? { ...was, items: was.items.filter((other) => other.id !== item.id) } : was,
      );
      const to = statuses.find((choice) => choice.value === action.to)!.label.toLowerCase();
      setDone(`Moved the ${noun} from ${item.name} to ${to}.`);
      // Its buttons have just gone; keep keyboard users at the top of the list, not nowhere.
      heading.current?.focus();
    } catch (error) {
      if (error instanceof AdminError && error.rejected) onRejected();
      else setFailure(message(error));
    } finally {
      setBusy(undefined);
    }
  }

  return (
    <section aria-labelledby={headingId}>
      <h2 id={headingId} ref={heading} tabIndex={-1} className="text-2xl font-light">
        {title}
      </h2>
      {hint && <p className="mt-1 text-sm text-muted">{hint}</p>}

      <div className="mt-4 flex flex-wrap items-center gap-2">
        <div role="group" aria-label="Show" className="flex flex-wrap gap-2">
          {statuses.map((choice) => (
            <button
              key={choice.value}
              type="button"
              aria-pressed={choice.value === status}
              onClick={() => show(choice.value)}
              className={CHOICE}
            >
              {choice.label}
            </button>
          ))}
        </div>
        <button type="button" onClick={() => show(status)} className={`${SECONDARY} ml-auto`}>
          Refresh
        </button>
      </div>

      <p role="status" className="mt-3 text-sm text-muted empty:mt-0">
        {done}
      </p>
      {failure && (
        <p role="alert" className="mt-3 text-danger">
          {failure}
        </p>
      )}

      {!current ? (
        <p className="mt-5 text-muted">Loading…</p>
      ) : current.error ? (
        <p role="alert" className="mt-5 text-danger">
          {current.error}
        </p>
      ) : current.items!.length === 0 ? (
        <p className="mt-5 text-muted">Nothing under &ldquo;{label}&rdquo;.</p>
      ) : (
        <>
          <ul aria-label={`${label} ${noun}s`} className={LIST_BOX}>
            {current.items!.map((item) => (
              <li key={item.id} className={LIST_ROW}>
                {children(item)}
                <div className="mt-3 flex flex-wrap gap-2">
                  {actions[status].map((action, index) => (
                    <button
                      key={action.to}
                      type="button"
                      aria-label={`${action.label}: ${noun} from ${item.name}`}
                      // `aria-disabled`, not `disabled`: a disabled button drops the focus.
                      aria-disabled={busy !== undefined}
                      onClick={() => move(item, action)}
                      className={index === 0 ? PRIMARY : SECONDARY}
                    >
                      {action.label}
                    </button>
                  ))}
                </div>
              </li>
            ))}
          </ul>
          {current.items!.length >= ADMIN_LIST_LIMIT && (
            <p className="mt-2 text-sm text-muted">Showing the newest {ADMIN_LIST_LIMIT}.</p>
          )}
        </>
      )}
    </section>
  );
}
