import { useMemo, useState } from "react";
import { projectCategories, projects } from "@/data/projects";
import ProjectRow from "@/components/ui/ProjectRow";
import Reveal from "@/components/ui/Reveal";
import SectionHeader from "@/components/ui/SectionHeader";

export default function Projects() {
  const [active, setActive] = useState("All");

  const ordered = useMemo(
    () => [...projects].sort((a, b) => Number(b.featured ?? false) - Number(a.featured ?? false)),
    []
  );

  const filtered = useMemo(
    () => (active === "All" ? ordered : ordered.filter((p) => p.category.includes(active))),
    [active, ordered]
  );

  return (
    <section id="work" className="mx-auto max-w-6xl scroll-mt-24 px-6 py-24 sm:py-32 lg:px-8">
      <SectionHeader number="02" eyebrow="Work" title="Selected projects">
        Eight systems, mostly built solo. Each one is a link through to what the problem was,
        what I actually did, and where it landed.
      </SectionHeader>

      <Reveal index={3} className="mt-12 flex flex-wrap gap-2">
        {projectCategories.map((category) => {
          const isActive = active === category;
          return (
            <button
              key={category}
              type="button"
              onClick={() => setActive(category)}
              aria-pressed={isActive}
              className={`label rounded-full border px-3.5 py-2 transition-colors ${
                isActive
                  ? "border-accent bg-accent text-accent-ink"
                  : "border-rule text-ink-muted hover:border-rule-strong hover:text-ink"
              }`}
            >
              {category}
            </button>
          );
        })}
      </Reveal>

      {/* Keyed on the filter so the list cross-fades when the selection changes. */}
      <div key={active} className="animate-fade-in mt-10 border-t border-rule">
        {filtered.map((project, i) => (
          <ProjectRow
            key={project.id}
            project={project}
            number={String(i + 1).padStart(2, "0")}
          />
        ))}
      </div>

      {filtered.length === 0 && (
        <p className="py-16 text-center text-ink-faint">No projects in this category yet.</p>
      )}
    </section>
  );
}
