import type { FollowAlong } from '@portfolio/shared';
import { isPlaceholder } from '@/lib/site';
import { ExternalIcon } from './icons';
import { BAND, CONTAINER, HEADING, OUTLINE_LINK, PILL } from './layout';

/**
 * The line above the cards, for Daniel to write (Simple View amendment §D7). While it starts with
 * `TODO` it is not shown.
 */
export const FOLLOWALONGS_INTRO = 'TODO: introduce the follow-alongs';

const EXTERNAL = { target: '_blank', rel: 'noopener noreferrer' } as const;

/**
 * Forked tutorial repos (Simple View amendment §D7, laid out after ouimet.info): full-width cards,
 * each crediting the original creator and linking to Daniel's copy. With no entries there is no
 * section at all.
 */
export function FollowAlongs({
  entries,
  intro = FOLLOWALONGS_INTRO,
}: {
  entries: FollowAlong[];
  intro?: string;
}) {
  if (entries.length === 0) return null;

  return (
    <section id="followalongs" aria-labelledby="followalongs-heading" className={BAND}>
      <div className={CONTAINER}>
        <h2 id="followalongs-heading" className={HEADING}>
          Follow-alongs
        </h2>
        {!isPlaceholder(intro) && <p className="mt-4 text-xl font-light text-pretty">{intro}</p>}
        <ul className="mt-5 flex flex-col gap-4">
          {entries.map((entry) => (
            <li key={entry.slug}>
              <article
                aria-labelledby={`followalong-${entry.slug}`}
                className="flex flex-col items-start gap-2 rounded-md border border-card-line bg-surface p-4"
              >
                <h3
                  id={`followalong-${entry.slug}`}
                  className="text-xl leading-tight font-medium text-balance"
                >
                  {entry.title}
                </h3>
                {entry.tags.length > 0 && (
                  <ul aria-label="Tags" className="flex flex-wrap gap-1">
                    {entry.tags.map((tag) => (
                      <li key={tag} className={PILL}>
                        {tag}
                      </li>
                    ))}
                  </ul>
                )}
                <p className="text-pretty">{entry.description}</p>
                <p className="text-muted">
                  Original by{' '}
                  <a
                    href={entry.original.url}
                    {...EXTERNAL}
                    className="rounded text-accent hover:underline"
                  >
                    {entry.original.author}
                    <ExternalIcon />
                    <span className="sr-only"> (opens in a new tab)</span>
                  </a>
                </p>
                <a href={entry.repo} {...EXTERNAL} className={`mt-2 ${OUTLINE_LINK}`}>
                  My repo
                  <span className="sr-only"> ({entry.title})</span>
                </a>
              </article>
            </li>
          ))}
        </ul>
      </div>
    </section>
  );
}
