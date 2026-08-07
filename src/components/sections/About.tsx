import Reveal from "@/components/ui/Reveal";
import SectionHeader from "@/components/ui/SectionHeader";

export default function About() {
  return (
    <section id="about" className="mx-auto max-w-6xl scroll-mt-24 px-6 py-24 sm:py-32 lg:px-8">
      <SectionHeader number="01" eyebrow="About" title="Backend-first, systems-minded" />

      <div className="mt-12 grid gap-8 md:grid-cols-12 md:gap-12">
        <div className="md:col-span-8 md:col-start-5">
          <div className="space-y-6 text-lg leading-relaxed text-ink-muted">
            <Reveal as="p">
              I&apos;m a fullstack software engineer based in Lagos, building production systems
              with Node.js, TypeScript, PostgreSQL, and Redis &mdash; currently deepening into
              Python and machine learning through a B.Sc. in Data Science at the University of
              Lagos.
            </Reveal>

            <Reveal as="p" index={1}>
              My focus is infrastructure that has to actually work under real conditions: payment
              systems that can&apos;t lose a transaction, auth flows that can&apos;t leak a
              session, queues that can&apos;t drop a job. I&apos;ve built fintech middleware for
              Nigeria&apos;s instant payment rails, subscription billing engines, and real-time
              incident systems handling concurrent multi-role traffic &mdash; usually as the sole
              backend developer on the team.
            </Reveal>

            <Reveal as="p" index={2}>
              I&apos;m not chasing polish for its own sake. I ship things that are documented,
              tested against edge cases, and deployed &mdash; not demos that only work on
              localhost. Right now I&apos;m building AEGIS, a subscription infrastructure layer
              for the Nomba ecosystem, while transitioning toward machine learning engineering.
            </Reveal>
          </div>

          <Reveal index={3}>
            <blockquote className="mt-12 border-l-2 border-accent pl-6 font-serif text-heading text-balance text-ink italic">
              Documented, tested against edge cases, and deployed &mdash; not demos that only work
              on localhost.
            </blockquote>
          </Reveal>
        </div>
      </div>
    </section>
  );
}
