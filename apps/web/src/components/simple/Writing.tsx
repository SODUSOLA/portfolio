import { POST_SOURCE_LABELS, type Post, type Project } from '@portfolio/shared';
import { formatDay } from '@/lib/format';
import { ExternalIcon } from './icons';
import { BAND, CONTAINER, HEADING, LIST_BOX, LIST_ROW, PILL } from './layout';

/**
 * The writing list (Simple View amendment §D6, laid out after ouimet.info): one bordered, striped
 * box with a row per post. The API sends the posts newest first, and the order is kept.
 */
export function Writing({ posts, projects }: { posts: Post[]; projects: Project[] }) {
  if (posts.length === 0) return null;
  const projectTitles = new Map(projects.map((project) => [project.slug, project.title]));

  return (
    <section id="writing" aria-labelledby="writing-heading" className={BAND}>
      <div className={CONTAINER}>
        <h2 id="writing-heading" className={HEADING}>
          Writing
        </h2>
        <ul className={LIST_BOX}>
          {posts.map((post) => {
            const project = post.relatedProject && projectTitles.get(post.relatedProject);
            return (
              <li
                key={post.url}
                className={`flex flex-col gap-x-4 gap-y-1 sm:flex-row sm:items-baseline ${LIST_ROW}`}
              >
                <time dateTime={post.publishedAt} className="shrink-0 text-sm text-muted sm:w-24">
                  {formatDay(post.publishedAt)}
                </time>
                <p className="min-w-0 flex-1 wrap-break-word">
                  <a
                    href={post.url}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="rounded text-accent hover:underline"
                  >
                    {post.title}
                    <ExternalIcon />
                    <span className="sr-only"> (opens in a new tab)</span>
                  </a>
                </p>
                <p className="flex flex-wrap items-center gap-2">
                  {project && (
                    <span className={PILL}>
                      <span className="sr-only">Related project: </span>
                      {project}
                    </span>
                  )}
                  <span className="rounded border border-card-line px-1.5 py-0.5 text-xs font-semibold text-muted">
                    <span className="sr-only">Source: </span>
                    {POST_SOURCE_LABELS[post.source]}
                  </span>
                </p>
              </li>
            );
          })}
        </ul>
      </div>
    </section>
  );
}
