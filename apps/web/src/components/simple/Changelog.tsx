import { UNRELEASED, type ChangelogRelease } from '@portfolio/shared';
import { formatDay, formatPartialDate } from '@/lib/format';
import { CopyLink } from './CopyLink';
import { ExternalIcon } from './icons';
import { BAND, CONTAINER, HEADING } from './layout';
import { OpenLinkedRelease } from './OpenLinkedRelease';

/** This many of the newest releases start unfolded. */
const OPEN = 3;

/** The Keep a Changelog headings, in the order they are shown. */
const KINDS = [
  { key: 'added', text: 'Added' },
  { key: 'changed', text: 'Changed' },
  { key: 'deprecated', text: 'Deprecated' },
  { key: 'removed', text: 'Removed' },
  { key: 'fixed', text: 'Fixed' },
] as const;

/** `2.0.0` -> `v2-0-0`, the release's address on the page; what is unreleased is `unreleased`. */
export const anchorFor = (version: string) =>
  version === UNRELEASED ? 'unreleased' : `v${version.replaceAll('.', '-')}`;

/** A day when the day is known, else the month or the year. */
const formatDate = (date: string) => (date.length > 7 ? formatDay(date) : formatPartialDate(date));

function Outside({ href, children }: { href: string; children: string }) {
  return (
    <a
      href={href}
      target="_blank"
      rel="noopener noreferrer"
      className="rounded text-accent underline underline-offset-4"
    >
      {children}
      <ExternalIcon />
      <span className="sr-only"> (opens in a new tab)</span>
    </a>
  );
}

/**
 * The career changelog (Simple View amendment §D8, laid out after ouimet.info): a note, then one
 * release per role, project or milestone. The API sends them newest first, and the order is kept.
 */
export function Changelog({ releases }: { releases: ChangelogRelease[] }) {
  if (releases.length === 0) return null;
  // What is not yet released sits on top and starts unfolded, besides the latest releases.
  const open = OPEN + releases.filter(({ version }) => version === UNRELEASED).length;

  return (
    <section id="changelog" aria-labelledby="changelog-heading" className={BAND}>
      <OpenLinkedRelease />
      <div className={CONTAINER}>
        <h2 id="changelog-heading" className={HEADING}>
          Career Changelog
        </h2>

        {/* Daniel's wording, from their own changelog. */}
        <p className="mt-5 rounded-md border border-callout-line bg-callout px-4 py-3 text-callout-ink">
          This changelog is a small experiment: my career, written like release notes.
        </p>
        <p className="mt-4 text-pretty">
          Format based on <Outside href="https://keepachangelog.com">Keep a Changelog</Outside> and{' '}
          <Outside href="https://semver.org">Semantic Versioning</Outside>.
        </p>
        <p className="mt-2 text-pretty">
          <strong className="font-semibold">Version rule:</strong> Major = new role or phase. Minor
          = project or product. Patch = certificate.
        </p>

        <ol className="mt-4">
          {releases.map((release, index) => {
            const { version, date, title } = release;
            const anchor = anchorFor(version);
            const unreleased = version === UNRELEASED;
            const name = unreleased ? 'the unreleased changes' : `version ${version}`;
            return (
              <li key={version} id={anchor} data-release className="border-t border-line py-4">
                <div className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-2">
                  <h3 className="min-w-0 text-2xl leading-tight font-light text-balance sm:text-3xl">
                    <a href={`#${anchor}`} className="rounded hover:underline">
                      {version}
                      {title && ` - ${title}`}
                      {date && (
                        <span className="text-muted">
                          {' '}
                          (<time dateTime={date}>{formatDate(date)}</time>)
                        </span>
                      )}
                    </a>
                  </h3>
                  <CopyLink anchor={anchor} name={name} />
                </div>
                <details open={index < open}>
                  <summary className="mt-2 w-fit cursor-pointer rounded text-accent">
                    Changes
                    <span className="sr-only">
                      {unreleased ? ' not yet released' : ` in version ${version}`}
                    </span>
                  </summary>
                  {KINDS.filter(({ key }) => release[key].length > 0).map(({ key, text }) => (
                    <div key={key} className="mt-3">
                      <h4 className="text-xl font-medium">{text}</h4>
                      <ul className="mt-1 list-disc space-y-1 pl-6 text-pretty">
                        {release[key].map((line) => (
                          <li key={line}>{line}</li>
                        ))}
                      </ul>
                    </div>
                  ))}
                </details>
              </li>
            );
          })}
        </ol>
      </div>
    </section>
  );
}
