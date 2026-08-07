import SectionHeader from "@/components/ui/SectionHeader";
import TimelineItem from "@/components/ui/TimelineItem";
import { timeline } from "@/data/timeline";

export default function Timeline() {
  return (
    <section id="journey" className="mx-auto max-w-6xl scroll-mt-24 px-6 py-24 sm:py-32 lg:px-8">
      <SectionHeader number="04" eyebrow="Journey" title="How I got here" />

      <div className="mt-14 border-t border-rule">
        {timeline.map((entry, i) => (
          <TimelineItem key={entry.id} entry={entry} index={i} />
        ))}
      </div>
    </section>
  );
}
