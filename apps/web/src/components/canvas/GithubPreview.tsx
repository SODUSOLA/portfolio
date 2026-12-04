'use client';

import { useEffect, useState } from 'react';
import { formatDay } from '@/lib/format';
import {
  buildReadmeDocument,
  createGithubClient,
  GithubError,
  type GithubErrorKind,
  type RepoPreview,
  type RepoRef,
} from './github';

/**
 * What the mini browser shows for a GitHub repository link, because github.com itself refuses to
 * be shown inside another page. The details come from GitHub's public API; the README is GitHub's
 * own rendering, shown in a sandboxed frame (see `buildReadmeDocument`).
 */

// One client for the whole visit, so reopening a repo doesn't spend more of GitHub's hourly limit.
const client = createGithubClient((input, init) => fetch(input, init));

// Canvas tokens (this preview always sits on the dark board), so the bar matches the notes.
const SEGMENT_COLORS = [
  'var(--cv-note-sky)',
  'var(--cv-note-mint)',
  'var(--cv-note-yellow)',
  'var(--cv-note-pink)',
  'var(--cv-note-lilac)',
  'var(--cv-edge)',
];

const ERROR_TEXT: Record<GithubErrorKind, string> = {
  'not-found': 'This repository could not be found. It may be private, or the name may be wrong.',
  'rate-limit': 'GitHub is limiting requests from this connection for now.',
  network: 'GitHub could not be reached.',
};

type Result = { key: string; preview: RepoPreview } | { key: string; error: GithubErrorKind };

export function GithubPreview({
  repo,
  address,
  onOpen,
}: {
  repo: RepoRef;
  /** The link as the visitor opened it, for the "View on GitHub" button. */
  address: string;
  /** Open another address in this same window (used for the project's live site). */
  onOpen: (address: string) => void;
}) {
  const key = `${repo.owner}/${repo.repo}`;
  const [result, setResult] = useState<Result | null>(null);

  useEffect(() => {
    let current = true;
    client.load({ owner: repo.owner, repo: repo.repo }).then(
      (preview) => current && setResult({ key, preview }),
      (error: unknown) =>
        current && setResult({ key, error: error instanceof GithubError ? error.kind : 'network' }),
    );
    // If the visitor moves on before the answer arrives, the late answer is ignored.
    return () => {
      current = false;
    };
  }, [key, repo.owner, repo.repo]);

  // `result` may still hold the previous repo while the next one loads.
  const ready = result?.key === key ? result : null;
  const newTab = (label: string) => (
    <a
      href={address}
      target="_blank"
      rel="noopener noreferrer"
      className="rounded-md bg-cv-accent px-5 py-2 font-bold text-cv-note-ink"
    >
      {label}
    </a>
  );

  if (!ready) {
    return (
      <p role="status" className="grid h-full place-items-center text-cv-muted">
        Loading {key} from GitHub…
      </p>
    );
  }

  if ('error' in ready) {
    return (
      <div className="flex h-full flex-col items-center justify-center gap-4 p-8 text-center">
        <p className="text-xl font-extrabold">{key} can&apos;t be shown here</p>
        <p role="alert" className="max-w-md text-cv-muted">
          {ERROR_TEXT[ready.error]} You can open it on GitHub instead.
        </p>
        {newTab(`Open ${key} on GitHub`)}
      </div>
    );
  }

  const { info, languages, readmeHtml } = ready.preview;
  const facts = [
    `${info.stars.toLocaleString('en-GB')} stars`,
    `${info.forks.toLocaleString('en-GB')} forks`,
    info.license,
    info.pushedAt ? `Updated ${formatDay(info.pushedAt)}` : null,
    info.archived ? 'Archived' : null,
  ].filter((fact): fact is string => Boolean(fact));

  return (
    <div className="h-full overflow-y-auto p-6">
      <h2 className="text-2xl font-extrabold">{info.fullName}</h2>
      {info.description && <p className="mt-2 text-lg">{info.description}</p>}

      <ul aria-label="Repository facts" className="mt-4 flex flex-wrap gap-2 text-sm">
        {facts.map((fact) => (
          <li key={fact} className="rounded-full border border-cv-line px-3 py-1">
            {fact}
          </li>
        ))}
      </ul>

      {languages.length > 0 && (
        <div className="mt-5">
          {/* The bar is decoration; the list under it says the same in words. */}
          <div aria-hidden="true" className="flex h-2 overflow-hidden rounded-full">
            {languages.map((language, index) => (
              <span
                key={language.name}
                style={{
                  width: `${language.percent}%`,
                  background: SEGMENT_COLORS[index % SEGMENT_COLORS.length],
                }}
              />
            ))}
          </div>
          <ul aria-label="Languages" className="mt-2 flex flex-wrap gap-x-4 gap-y-1 text-sm">
            {languages.map((language) => (
              <li key={language.name}>
                {language.name} <span className="text-cv-muted">{language.percent}%</span>
              </li>
            ))}
          </ul>
        </div>
      )}

      {info.topics.length > 0 && (
        <ul aria-label="Topics" className="mt-4 flex flex-wrap gap-2 text-sm">
          {info.topics.map((topic) => (
            <li key={topic} className="rounded-full bg-cv-bg px-3 py-1">
              {topic}
            </li>
          ))}
        </ul>
      )}

      <div className="mt-6 flex flex-wrap gap-3">
        {newTab('View on GitHub')}
        {info.homepage && (
          <button
            type="button"
            onClick={() => onOpen(info.homepage!)}
            className="rounded-md border border-cv-line px-5 py-2 font-bold hover:bg-cv-bg"
          >
            Open the live site
          </button>
        )}
      </div>

      <h3 className="mt-8 text-lg font-extrabold">README</h3>
      {readmeHtml ? (
        <iframe
          title={`README of ${info.fullName}`}
          srcDoc={buildReadmeDocument(readmeHtml, repo, info.defaultBranch)}
          // No scripts, no access to this site; links may open new tabs.
          sandbox="allow-popups allow-popups-to-escape-sandbox"
          className="mt-3 h-[28rem] w-full rounded-md border border-cv-line bg-white"
        />
      ) : (
        <p className="mt-2 text-cv-muted">This repository has no README.</p>
      )}
    </div>
  );
}
