import { useState } from "react";
import { ArrowUpRight, Check, Copy } from "lucide-react";
import Reveal from "@/components/ui/Reveal";
import MetaGrid from "@/components/ui/MetaGrid";
import { GitHubIcon, LinkedInIcon } from "@/components/ui/Icons";
import { site } from "@/config/site";

export default function Contact() {
  const [copied, setCopied] = useState(false);

  const copyEmail = async () => {
    try {
      await navigator.clipboard.writeText(site.email);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      window.location.href = `mailto:${site.email}`;
    }
  };

  return (
    <section id="contact" className="mx-auto max-w-6xl scroll-mt-24 px-6 py-24 sm:py-32 lg:px-8">
      <div className="border-t border-rule pt-6">
        <Reveal className="label flex items-baseline gap-3 text-ink-faint">
          <span className="text-accent">05</span>
          <span>Contact</span>
        </Reveal>

        <Reveal as="h2" index={1} className="mt-10 font-serif text-display text-balance text-ink">
          Let&apos;s build something{" "}
          <span className="text-accent italic">reliable</span>
        </Reveal>

        <Reveal index={2} className="measure mt-8 text-lede text-ink-muted">
          Open to backend engineering roles and collaborations. Reach out directly &mdash; I
          answer every message.
        </Reveal>

        <Reveal index={3} className="mt-12 flex flex-wrap items-center gap-x-6 gap-y-4">
          <a
            href={`mailto:${site.email}`}
            className="group inline-flex items-center gap-2 rounded-full bg-accent px-6 py-3.5 text-sm font-medium text-accent-ink transition-transform duration-300 hover:-translate-y-0.5"
          >
            {site.email}
            <ArrowUpRight className="size-4 transition-transform duration-300 group-hover:-translate-y-0.5 group-hover:translate-x-0.5" />
          </a>

          <button
            type="button"
            onClick={copyEmail}
            className="inline-flex items-center gap-2 rounded-full border border-rule px-5 py-3.5 text-sm text-ink-muted transition-colors hover:border-rule-strong hover:text-ink"
          >
            {copied ? <Check className="size-4 text-accent" /> : <Copy className="size-4" />}
            <span aria-live="polite">{copied ? "Copied" : "Copy address"}</span>
          </button>
        </Reveal>

        <Reveal index={4}>
          <MetaGrid
            className="mt-16"
            columns={3}
            items={[
              {
                label: "Phone",
                value: (
                  <a href={`tel:${site.phone}`} className="link-underline text-ink">
                    {site.phoneDisplay}
                  </a>
                ),
              },
              {
                label: "GitHub",
                value: (
                  <a
                    href={site.github}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="link-underline inline-flex items-center gap-2 text-ink"
                  >
                    <GitHubIcon className="size-4 text-ink-faint" />
                    SODUSOLA
                  </a>
                ),
              },
              {
                label: "LinkedIn",
                value: (
                  <a
                    href={site.linkedin}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="link-underline inline-flex items-center gap-2 text-ink"
                  >
                    <LinkedInIcon className="size-4 text-ink-faint" />
                    oluwasemilore-dev
                  </a>
                ),
              },
            ]}
          />
        </Reveal>
      </div>
    </section>
  );
}
