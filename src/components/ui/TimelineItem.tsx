import Reveal from "@/components/ui/Reveal";
import type { TimelineEntry } from "@/data/timeline";

export default function TimelineItem({ entry, index }: { entry: TimelineEntry; index: number }) {
  return (
    <Reveal index={index} className="group grid gap-3 border-b border-rule py-8 md:grid-cols-12 md:gap-12">
      <div className="md:col-span-4">
        <p className="label flex items-center gap-2 text-ink-faint">
          {entry.current && (
            <span className="size-1.5 rounded-full bg-accent" aria-hidden="true" />
          )}
          {entry.period}
        </p>
      </div>

      <div className="md:col-span-8">
        <h3 className="font-serif text-heading text-ink">{entry.title}</h3>
        <p className="mt-1 text-sm text-accent">{entry.org}</p>
        <p className="measure mt-3 leading-relaxed text-ink-muted">{entry.description}</p>
      </div>
    </Reveal>
  );
}
