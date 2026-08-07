import { ArrowUpRight } from "lucide-react";
import { Link } from "@/components/Router";
import { statusLabels, type Project } from "@/data/projects";

const statusDot: Record<Project["status"], string> = {
  live: "bg-emerald-500",
  "in-progress": "bg-accent",
  "hackathon-build": "bg-amber-500",
  "demo-down": "bg-ink-faint",
};

/**
 * One line of the work index. The whole row is the link; everything inside is
 * presentational so there's a single tab stop and a single hit target per project.
 */
export default function ProjectRow({ project, number }: { project: Project; number: string }) {
  return (
    <Link
      to={`/work/${project.id}`}
      className="group grid grid-cols-[auto_1fr_auto] items-baseline gap-x-4 gap-y-2 border-b border-rule py-7 transition-colors hover:border-rule-strong sm:gap-x-8 md:grid-cols-[3rem_1fr_14rem_auto]"
    >
      <span className="label text-ink-faint transition-colors group-hover:text-accent">
        {number}
      </span>

      <div className="min-w-0">
        <h3 className="font-serif text-heading text-ink transition-colors group-hover:text-accent">
          {project.title}
        </h3>
        <p className="mt-1 text-sm text-ink-muted">{project.tagline}</p>

        <ul className="mt-3 flex flex-wrap gap-x-3 gap-y-1 md:hidden">
          {project.stack.slice(0, 4).map((tech) => (
            <li key={tech} className="label text-ink-faint">
              {tech}
            </li>
          ))}
        </ul>
      </div>

      {/* Metadata column, desktop only — it would crowd the title on narrow screens. */}
      <div className="hidden md:block">
        <p className="label flex items-center gap-2 text-ink-faint">
          <span
            className={`size-1.5 shrink-0 rounded-full ${statusDot[project.status]}`}
            aria-hidden="true"
          />
          {statusLabels[project.status]}
        </p>
        <p className="mt-2 truncate text-xs text-ink-faint">
          {[project.year, project.context].filter(Boolean).join(" · ") ||
            project.category.join(" · ")}
        </p>
      </div>

      <ArrowUpRight className="size-5 shrink-0 text-ink-faint transition-all duration-300 group-hover:-translate-y-0.5 group-hover:translate-x-0.5 group-hover:text-accent" />
    </Link>
  );
}
