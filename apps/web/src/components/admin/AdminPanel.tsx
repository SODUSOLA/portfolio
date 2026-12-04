'use client';

import Link from 'next/link';
import { useCallback, useState, type FormEvent } from 'react';
import { CONTAINER } from '@/components/simple/layout';
import { AdminError, listNotes } from '@/lib/admin-api';
import { useAdminKey } from './admin-key';
import { Notes } from './Notes';
import { Orders } from './Orders';
import { CHOICE, PRIMARY, SECONDARY } from './styles';

const PAGES = [
  { id: 'notes', label: 'Guestbook notes', Component: Notes },
  { id: 'orders', label: 'Orders', Component: Orders },
] as const;

/** Asks for the key and tries it against the API before keeping it. */
function KeyForm({ notice, onUnlock }: { notice?: string; onUnlock: (key: string) => void }) {
  const [value, setValue] = useState('');
  const [error, setError] = useState(notice);
  const [checking, setChecking] = useState(false);

  async function submit(event: FormEvent) {
    event.preventDefault();
    const key = value.trim();
    if (checking) return;
    if (!key) {
      setError('Enter your admin key.');
      return;
    }
    setChecking(true);
    setError(undefined);
    try {
      await listNotes(key, 'pending');
      onUnlock(key);
    } catch (problem) {
      setError(problem instanceof AdminError ? problem.message : 'Something went wrong.');
      setChecking(false);
    }
  }

  return (
    <form onSubmit={submit} noValidate className="max-w-sm">
      <label htmlFor="admin-key" className="block font-medium">
        Admin key
      </label>
      <input
        id="admin-key"
        type="password"
        autoComplete="current-password"
        value={value}
        onChange={(event) => setValue(event.target.value)}
        aria-invalid={error ? true : undefined}
        aria-describedby={error ? 'admin-key-error' : undefined}
        className="mt-1 w-full rounded-md border border-field-line bg-surface px-3 py-2"
      />
      {error && (
        <p id="admin-key-error" role="alert" className="mt-2 text-danger">
          {error}
        </p>
      )}
      <button type="submit" aria-disabled={checking} className={`${PRIMARY} mt-3`}>
        {checking ? 'Checking…' : 'Unlock'}
      </button>
      <p className="mt-3 text-sm text-muted">
        The key stays in this tab until you lock the page or close the tab.
      </p>
    </form>
  );
}

/**
 * The /admin page: moderate guestbook notes and keep track of Kitchen orders. It holds no data of
 * its own; every list and change goes through the API, which checks the key each time.
 */
export function AdminPanel() {
  const [key, setKey] = useAdminKey();
  const [page, setPage] = useState<(typeof PAGES)[number]['id']>('notes');
  const [notice, setNotice] = useState<string>();

  const reject = useCallback(() => {
    setNotice('That key is no longer accepted. Enter it again.');
    setKey(null);
  }, [setKey]);

  const { Component } = PAGES.find((entry) => entry.id === page)!;

  return (
    <div className="simple-theme min-h-dvh">
      <header className="border-b border-line">
        <div className={`${CONTAINER} flex flex-wrap items-center justify-between gap-3 py-3`}>
          <h1 className="text-xl">Admin</h1>
          <div className="flex items-center gap-3">
            <Link href="/" className="text-accent underline-offset-4 hover:underline">
              Back to the site
            </Link>
            {key && (
              <button
                type="button"
                onClick={() => {
                  setNotice(undefined);
                  setKey(null);
                }}
                className={SECONDARY}
              >
                Lock
              </button>
            )}
          </div>
        </div>
      </header>
      <main id="main" tabIndex={-1} className={`${CONTAINER} py-6`}>
        {key === undefined ? (
          <p className="text-muted">Loading…</p>
        ) : key === null ? (
          <KeyForm
            notice={notice}
            onUnlock={(next) => {
              setNotice(undefined);
              setKey(next);
            }}
          />
        ) : (
          <>
            <nav aria-label="Admin pages" className="mb-6 flex flex-wrap gap-2">
              {PAGES.map((entry) => (
                <button
                  key={entry.id}
                  type="button"
                  aria-pressed={entry.id === page}
                  onClick={() => setPage(entry.id)}
                  className={CHOICE}
                >
                  {entry.label}
                </button>
              ))}
            </nav>
            <Component key={page} adminKey={key} onRejected={reject} />
          </>
        )}
      </main>
    </div>
  );
}
