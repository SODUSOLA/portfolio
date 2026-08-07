import { ArrowDown, ArrowUpRight, Download } from "lucide-react";
import { Link } from "@/components/Router";
import Reveal from "@/components/ui/Reveal";
import MetaGrid from "@/components/ui/MetaGrid";
import { site } from "@/config/site";
import { projects } from "@/data/projects";

const index = [
  { label: "Focus", value: "Backend & infrastructure" },
  { label: "Shipped", value: `${projects.length} projects` },
  { label: "Based in", value: site.location },
  { label: "Studying", value: "B.Sc. Data Science, UNILAG" },
];

export default function Hero() {
  return (
    <section className="mx-auto max-w-6xl px-6 pt-32 pb-8 sm:pt-40 lg:px-8">
      {/* Masthead rule */}
      <Reveal className="label flex items-center justify-between border-b border-rule pb-3 text-ink-faint">
        <span className="flex items-center gap-2">
          <span className="relative flex size-1.5">
            <span className="absolute inline-flex size-full animate-ping rounded-full bg-accent opacity-60" />
            <span className="relative inline-flex size-1.5 rounded-full bg-accent" />
          </span>
          Open to backend roles
        </span>
        <span className="hidden sm:inline">{site.location}</span>
      </Reveal>

      <Reveal as="h1" index={1} className="mt-10 font-serif text-display text-ink sm:mt-14">
        Oluwasemilore
        <span className="block text-ink-muted italic">Odusola</span>
      </Reveal>

      <div className="mt-12 grid gap-8 border-t border-rule pt-8 sm:mt-16 md:grid-cols-12 md:gap-12">
        <Reveal as="p" index={2} className="label pt-1.5 text-accent md:col-span-4">
          {site.role}
        </Reveal>

        <Reveal index={3} className="md:col-span-8">
          <p className="text-lede text-balance text-ink-muted">{site.tagline}</p>

          <div className="mt-10 flex flex-wrap items-center gap-x-8 gap-y-4">
            <Link
              to="/#work"
              className="group inline-flex items-center gap-2 rounded-full bg-accent px-6 py-3 text-sm font-medium text-accent-ink transition-transform duration-300 hover:-translate-y-0.5"
            >
              View the work
              <ArrowDown className="size-4 transition-transform duration-300 group-hover:translate-y-0.5" />
            </Link>

            <a
              href={`mailto:${site.email}`}
              className="link-underline inline-flex items-center gap-1.5 text-sm font-medium text-ink"
            >
              {site.email}
              <ArrowUpRight className="size-3.5 text-ink-faint" />
            </a>

            {site.resumeUrl && (
              <a
                href={site.resumeUrl}
                download
                className="link-underline inline-flex items-center gap-1.5 text-sm font-medium text-ink"
              >
                <Download className="size-3.5 text-ink-faint" />
                Resume
              </a>
            )}
          </div>
        </Reveal>
      </div>

      {/* Index strip — the "contents" line of the front page. */}
      <Reveal index={4} className="mt-16 sm:mt-20">
        <MetaGrid items={index} columns={4} />
      </Reveal>
    </section>
  );
}
