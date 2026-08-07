import { ArrowLeft, ArrowRight, ArrowUpRight } from "lucide-react";
import { Link } from "@/components/Router";
import Reveal from "@/components/ui/Reveal";
import MetaGrid from "@/components/ui/MetaGrid";
import { GitHubIcon } from "@/components/ui/Icons";
import { projects, statusLabels, type Project } from "@/data/projects";
import { useDocumentMeta } from "@/lib/meta";
import { site } from "@/config/site";

function Block({
  number,
  title,
  children,
  index,
}: {
  number: string;
  title: string;
  children: React.ReactNode;
  index: number;
}) {
  return (
    <Reveal index={index} className="grid gap-4 border-t border-rule py-10 md:grid-cols-12 md:gap-12">
      <h2 className="label flex items-baseline gap-3 text-ink-faint md:col-span-4">
        <span className="text-accent">{number}</span>
        <span>{title}</span>
      </h2>
      <div className="md:col-span-8">{children}</div>
    </Reveal>
  );
}

export default function ProjectDetail({ project }: { project: Project }) {
  useDocumentMeta({
    title: `${project.title} — ${project.tagline} · ${site.shortName}`,
    description: project.problem,
    path: `/work/${project.id}`,
  });

  const position = projects.findIndex((p) => p.id === project.id);
  const next = projects[(position + 1) % projects.length];

  return (
    <article className="mx-auto max-w-6xl px-6 pt-32 pb-24 lg:px-8">
      <Reveal>
        <Link
          to="/#work"
          className="label inline-flex items-center gap-2 text-ink-faint transition-colors hover:text-accent"
        >
          <ArrowLeft className="size-3.5" />
          All work
        </Link>
      </Reveal>

      <Reveal index={1} className="mt-10 border-t border-rule pt-8">
        <p className="label text-accent">
          {[project.year, project.context].filter(Boolean).join(" · ") || statusLabels[project.status]}
        </p>
        <h1 className="mt-6 font-serif text-title text-balance text-ink">{project.title}</h1>
        <p className="mt-4 text-lede text-balance text-ink-muted">{project.tagline}</p>
      </Reveal>

      {/* Facts strip */}
      <Reveal index={2}>
        <MetaGrid
          className="mt-12"
          columns={4}
          items={[
            { label: "Status", value: statusLabels[project.status] },
            ...(project.engagement ? [{ label: "Role", value: project.engagement }] : []),
            ...(project.facts ?? []),
          ]}
        />
      </Reveal>

      <div className="mt-16">
        <Block number="01" title="The problem" index={0}>
          <p className="text-lg leading-relaxed text-ink-muted">{project.problem}</p>
        </Block>

        <Block number="02" title="What I built" index={1}>
          <p className="text-lg leading-relaxed text-ink-muted">{project.role}</p>
        </Block>

        <Block number="03" title="Where it landed" index={2}>
          <p className="text-lg leading-relaxed text-ink-muted">{project.outcome}</p>
        </Block>

        <Block number="04" title="Stack" index={3}>
          <ul className="flex flex-wrap gap-2">
            {project.stack.map((tech) => (
              <li
                key={tech}
                className="rounded-full border border-rule px-3 py-1.5 text-sm text-ink-muted"
              >
                {tech}
              </li>
            ))}
          </ul>

          <div className="mt-8 flex flex-wrap gap-x-6 gap-y-3">
            {project.githubUrl && (
              <a
                href={project.githubUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="link-underline inline-flex items-center gap-2 text-sm font-medium text-ink"
              >
                <GitHubIcon className="size-4 text-ink-faint" />
                Source code
                <ArrowUpRight className="size-3.5 text-ink-faint" />
              </a>
            )}
            {project.liveUrl && (
              <a
                href={project.liveUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="link-underline inline-flex items-center gap-2 text-sm font-medium text-ink"
              >
                {project.status === "demo-down" ? "Demo (currently offline)" : "Live demo"}
                <ArrowUpRight className="size-3.5 text-ink-faint" />
              </a>
            )}
          </div>
        </Block>
      </div>

      <Reveal className="border-t border-rule pt-8">
        <Link to={`/work/${next.id}`} className="group flex items-baseline justify-between gap-6">
          <span>
            <span className="label text-ink-faint">Next project</span>
            <span className="mt-2 block font-serif text-heading text-ink transition-colors group-hover:text-accent">
              {next.title}
            </span>
          </span>
          <ArrowRight className="size-5 shrink-0 text-ink-faint transition-all duration-300 group-hover:translate-x-1 group-hover:text-accent" />
        </Link>
      </Reveal>
    </article>
  );
}
