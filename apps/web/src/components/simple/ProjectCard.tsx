import type { Project } from '@portfolio/shared';
import { useId } from 'react';
import { OUTLINE_LINK, PILL } from './layout';

const LINKS = [
  { key: 'github', text: 'GitHub' },
  { key: 'live', text: 'Live' },
] as const;

/** One project (Simple View amendment §D3): title, stack tags, one-line summary and links. */
export function ProjectCard({ project }: { project: Project }) {
  const titleId = useId();
  const links = LINKS.filter(({ key }) => project.links[key]);
  const main = project.links.live ?? project.links.github;

  return (
    <article
      aria-labelledby={titleId}
      className="flex h-full min-h-80 flex-col gap-2 rounded-md border border-card-line bg-surface p-4"
    >
      {/* Blue, and a link, when there is somewhere to go: the live site first, else the code. */}
      <h3 id={titleId} className="text-balance text-xl leading-tight font-medium">
        {main ? (
          <a
            href={main}
            target="_blank"
            rel="noopener noreferrer"
            className="text-accent hover:underline"
          >
            {project.title}
          </a>
        ) : (
          project.title
        )}
      </h3>
      <ul aria-label="Stack" className="flex flex-wrap gap-1">
        {project.stack.map((tech) => (
          <li key={tech} className={PILL}>
            {tech}
          </li>
        ))}
      </ul>
      <p className="text-pretty">{project.summary}</p>
      {links.length > 0 && (
        <p className="mt-auto flex justify-center gap-3 pt-6">
          {links.map(({ key, text }) => (
            <a
              key={key}
              href={project.links[key]}
              target="_blank"
              rel="noopener noreferrer"
              className={OUTLINE_LINK}
            >
              {text}
              {/* Tells the links apart out of context, while still starting with the visible text. */}
              <span className="sr-only"> ({project.title})</span>
            </a>
          ))}
        </p>
      )}
    </article>
  );
}
