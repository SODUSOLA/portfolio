import type { ExperienceEntry } from '@portfolio/shared';
import { formatPartialDate } from '@/lib/format';
import { BAND, CONTAINER, HEADING, LIST_BOX, LIST_ROW } from './layout';

/** "Sep 2026 – Nov 2026", "Jul 2026 – Present", or just "2026" when it began and ended there. */
function Dates({ start, end }: Pick<ExperienceEntry, 'start' | 'end'>) {
  const from = <time dateTime={start}>{formatPartialDate(start)}</time>;
  if (end === start) return from;
  return (
    <>
      {from} – {end ? <time dateTime={end}>{formatPartialDate(end)}</time> : 'Present'}
    </>
  );
}

/**
 * The experience list (Simple View amendment §D4): plain and compact, with the dates beside each
 * role. Entries keep the order the API sends them in. Nothing moves.
 */
export function Experience({ entries }: { entries: ExperienceEntry[] }) {
  if (entries.length === 0) return null;

  return (
    <section id="experience" aria-labelledby="experience-heading" className={BAND}>
      <div className={CONTAINER}>
        <h2 id="experience-heading" className={HEADING}>
          Experience
        </h2>
        <ol className={LIST_BOX}>
          {entries.map((entry) => (
            <li key={entry.id} className={`flex flex-col gap-x-6 gap-y-1 sm:flex-row ${LIST_ROW}`}>
              <p data-testid="dates" className="shrink-0 text-sm text-muted sm:w-44 sm:pt-1">
                <Dates start={entry.start} end={entry.end} />
              </p>
              <div className="min-w-0">
                <h3 className="text-lg leading-snug font-medium">{entry.role}</h3>
                <p className="text-muted">{entry.org}</p>
                <ul className="mt-2 list-disc space-y-1 pl-5 text-pretty">
                  {entry.bullets.map((bullet) => (
                    <li key={bullet}>{bullet}</li>
                  ))}
                </ul>
              </div>
            </li>
          ))}
        </ol>
      </div>
    </section>
  );
}
