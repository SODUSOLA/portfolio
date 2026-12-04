import type { SkillCategory } from '@portfolio/shared';
import { BAND, CONTAINER, HEADING, LIST_BOX, LIST_ROW, PILL } from './layout';

/** Skills as grey tags, grouped by category (Simple View amendment §D5). Nothing can be dragged. */
export function Skills({ categories }: { categories: SkillCategory[] }) {
  if (categories.length === 0) return null;

  return (
    <section id="skills" aria-labelledby="skills-heading" className={BAND}>
      <div className={CONTAINER}>
        <h2 id="skills-heading" className={HEADING}>
          Skills
        </h2>
        <ul className={LIST_BOX}>
          {categories.map(({ category, skills }) => (
            <li
              key={category}
              className={`flex flex-col gap-x-6 gap-y-2 sm:flex-row sm:items-baseline ${LIST_ROW}`}
            >
              <h3 className="shrink-0 font-medium sm:w-56">{category}</h3>
              <ul aria-label={category} className="flex min-w-0 flex-wrap gap-1.5">
                {skills.map((skill) => (
                  <li key={skill} className={PILL}>
                    {skill}
                  </li>
                ))}
              </ul>
            </li>
          ))}
        </ul>
      </div>
    </section>
  );
}
