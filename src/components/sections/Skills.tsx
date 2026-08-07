import Reveal from "@/components/ui/Reveal";
import SectionHeader from "@/components/ui/SectionHeader";
import { skillCategories } from "@/data/skills";

export default function Skills() {
  return (
    <section id="stack" className="mx-auto max-w-6xl scroll-mt-24 px-6 py-24 sm:py-32 lg:px-8">
      <SectionHeader number="03" eyebrow="Stack" title="What I work with">
        Tools I&apos;ve shipped something real with — not a list of everything I&apos;ve read
        the docs for.
      </SectionHeader>

      <dl className="mt-14 border-t border-rule">
        {skillCategories.map((group, i) => (
          <Reveal
            key={group.category}
            index={i}
            className="grid gap-3 border-b border-rule py-6 md:grid-cols-12 md:gap-12"
          >
            <dt className="label pt-1 text-ink-faint md:col-span-4">{group.category}</dt>
            <dd className="md:col-span-8">
              <ul className="flex flex-wrap gap-x-2 gap-y-2">
                {group.skills.map((skill) => (
                  <li
                    key={skill}
                    className="rounded-full border border-rule px-3 py-1.5 text-sm text-ink-muted transition-colors hover:border-accent hover:text-ink"
                  >
                    {skill}
                  </li>
                ))}
              </ul>
            </dd>
          </Reveal>
        ))}
      </dl>
    </section>
  );
}
